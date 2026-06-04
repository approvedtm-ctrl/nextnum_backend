import VirtualNumber from '../models/VirtualNumber.js';
import SMS from '../models/SMS.js';
import Wallet from '../models/Wallet.js';
import Transaction from '../models/Transaction.js';
import mongoose from 'mongoose';

const GRIZZLY_BASE_URL = process.env.GRIZZLY_BASE_URL || 'https://api.grizzlysms.com/stubs/handler_api.php';
const GRIZZLY_KEY = process.env.GRIZZLY_SMS_KEY;

const COUNTRY_MAPPING = {
    'ru': 0, 'in': 22, 'us': 12, 'id': 6, 'br': 7, 'bd': 19, 'gb': 16,
    'de': 15, 'fr': 14, 'tr': 17, 'ng': 21, 'cn': 3, 'ca': 20, 'pk': 24, 'eg': 23
};

export const getServices = async (req, res) => {
    try {
        const { country } = req.query;
        // Reordering parameters to match user example: api_key first, then action
        const url = `${GRIZZLY_BASE_URL}?api_key=${GRIZZLY_KEY}&action=getServices${country ? `&country=${country}` : ''}`;
        console.log('Fetching Grizzly services from:', url.replace(GRIZZLY_KEY, '***'));

        const response = await fetch(url, {
            headers: { 'User-Agent': 'GrizzlySMS-Partner-Client' }
        });

        const text = await response.text();

        try {
            const data = JSON.parse(text);
            res.json(data);
        } catch (e) {
            // If not JSON, it might be an error string or colon-separated values
            if (text === 'NO_KEY') return res.status(401).json({ error: 'Grizzly API Key is missing or invalid' });
            res.json({ status: 'RAW', data: text });
        }
    } catch (error) {
        console.error('Grizzly getServices error:', error);
        res.status(500).json({ error: 'Failed to fetch services from Grizzly' });
    }
};

export const getNumber = async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
        const userId = req.user._id;
        const { service, country, price } = req.body;

        if (!service || !country) {
            return res.status(400).json({ error: 'Service and country are required' });
        }

        // Check wallet balance
        const wallet = await Wallet.findOne({ userId }).session(session);
        if (!wallet || wallet.balance < price) {
            await session.abortTransaction();
            return res.status(400).json({ error: 'Insufficient balance' });
        }

        // Request number from Grizzly - Matching user example exactly
        const countryId = COUNTRY_MAPPING[country] !== undefined ? COUNTRY_MAPPING[country] : country;
        const url = `${GRIZZLY_BASE_URL}?api_key=${GRIZZLY_KEY}&action=getNumber&service=${service}&country=${countryId}`;
        console.log('Requesting Grizzly number from:', url.replace(GRIZZLY_KEY, '***'));

        const response = await fetch(url, {
            headers: { 'User-Agent': 'GrizzlySMS-Partner-Client' }
        });

        const text = await response.text();

        let data;
        try {
            data = JSON.parse(text);
        } catch (e) {
            // Handle common Grizzly text responses
            if (text.startsWith('ACCESS_NUMBER:')) {
                const parts = text.split(':');
                data = { status: 'SUCCESS', id: parts[1], number: parts[2] };
            } else {
                await session.abortTransaction();
                return res.status(400).json({ error: `Grizzly API Error: ${text}` });
            }
        }

        if (data.status === 'ERROR' || !data.number) {
            await session.abortTransaction();
            return res.status(400).json({ error: data.error || 'Failed to get number from Grizzly' });
        }

        const { id, number } = data;

        // Deduct balance
        wallet.balance -= price;
        await wallet.save({ session });

        // Create virtual number record
        const expiresAt = new Date();
        expiresAt.setMinutes(expiresAt.getMinutes() + 20); // Default 20 mins for activations

        const virtualNumber = await VirtualNumber.create([{
            number,
            country,
            areaCode: 'N/A',
            provider: 'grizzlysms',
            price,
            status: 'active',
            userId,
            activatedAt: new Date(),
            expiresAt,
            externalId: id,
            providerData: { serviceCode: service },
            duration: 0.33 // ~20 mins
        }], { session });

        // Create transaction
        await Transaction.create([{
            userId,
            type: 'purchase',
            amount: -price,
            currency: 'USD',
            status: 'completed',
            description: `Grizzly SMS: ${service} number ${number}`
        }], { session });

        await session.commitTransaction();
        res.json(virtualNumber[0]);
    } catch (error) {
        await session.abortTransaction();
        console.error('Grizzly getNumber error:', error);
        res.status(500).json({ error: 'Internal server error' });
    } finally {
        session.endSession();
    }
};

export const finishActivation = async (req, res) => {
    try {
        const { activationId } = req.body;
        const url = `${GRIZZLY_BASE_URL}?api_key=${GRIZZLY_KEY}&action=setStatus&id=${activationId}&status=1`;

        const response = await fetch(url, {
            headers: { 'User-Agent': 'GrizzlySMS-Partner-Client' }
        });

        const text = await response.text();

        let data;
        try {
            data = JSON.parse(text);
        } catch (e) {
            data = { status: text === 'ACCESS_READY' || text === 'ACCESS_RETRY_GET' || text === 'ACCESS_ACTIVATION' ? 'SUCCESS' : 'ERROR', message: text };
        }

        if (data.status === 'SUCCESS') {
            await VirtualNumber.findOneAndUpdate(
                { externalId: activationId },
                { status: 'expired' }
            );
        }

        res.json(data);
    } catch (error) {
        console.error('Grizzly finishActivation error:', error);
        res.status(500).json({ error: 'Failed to finish activation' });
    }
};

/**
 * PUSH_SMS - Webhook from Grizzly SMS
 */
export const pushSms = async (req, res) => {
    try {
        console.log('Incoming Grizzly Webhook:', req.body);
        const { activationId, text, service, code } = req.body;

        if (!activationId) {
            return res.status(400).json({ status: 'ERROR', error: 'Missing activationId' });
        }

        // Find the virtual number by activationId (externalId)
        const vNumber = await VirtualNumber.findOne({
            externalId: activationId.toString(),
            status: 'active'
        });

        if (!vNumber) {
            console.log(`No active virtual number found for activationId: ${activationId}`);
            // Still respond with 200 as per Grizzly requirement to stop retries if number is just not active anymore
            return res.status(200).json({ status: 'SUCCESS', message: 'Number not active/found' });
        }

        // Create SMS record
        await SMS.create({
            virtualNumberId: vNumber._id,
            from: 'GrizzlySMS', // Webhook doesn't provide sender phone specifically, but text has it usually
            to: vNumber.number,
            message: text,
            code: code, // Save the extracted code
            receivedAt: new Date()
        });

        res.status(200).send('OK'); // Responding with 200 OK as expected
    } catch (error) {
        console.error('Grizzly pushSms error:', error);
        res.status(500).json({ status: 'ERROR', error: 'Internal server error' });
    }
};
