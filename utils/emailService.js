import nodemailer from 'nodemailer';

/**
 * Email Service for sending OTPs
 * Uses nextnum@duck.com as the sender
 */
class EmailService {
    constructor() {
        // Placeholder credentials - User should update these in .env
        this.transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST || 'smtp.gmail.com',
            port: process.env.SMTP_PORT || 587,
            secure: false, // true for 465, false for other ports
            auth: {
                user: process.env.SMTP_USER || 'nextnum@duck.com',
                pass: process.env.SMTP_PASS || 'your-app-password',
            },
        });
    }

    async sendOTP(email, otp, type = 'login') {
        const subject = type === 'signup'
            ? 'Verify your NextNum Account'
            : 'NextNum 2FA Verification Code';

        const message = type === 'signup'
            ? `Welcome to NextNum! Your verification code is: ${otp}`
            : `Your NextNum 2FA code is: ${otp}. It will expire in 10 minutes.`;

        try {
            const info = await this.transporter.sendMail({
                from: `"NextNum Support" <${process.env.SMTP_USER || 'nextnum@duck.com'}>`,
                to: email,
                subject: subject,
                text: message,
                html: `
                    <div style="font-family: sans-serif; padding: 20px; color: #333;">
                        <h2 style="color: #ff6b00;">NextNum Verification</h2>
                        <p>${type === 'signup' ? 'Welcome to NextNum! Please use the code below to complete your registration.' : 'Please use the following code to complete your login.'}</p>
                        <div style="background: #f4f4f4; padding: 20px; border-radius: 10px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
                            ${otp}
                        </div>
                        <p style="font-size: 12px; color: #999;">This code will expire in 10 minutes. If you did not request this code, please ignore this email.</p>
                    </div>
                `,
            });
            console.log('Message sent: %s', info.messageId);
            return true;
        } catch (error) {
            console.error('Email send error:', error);
            return false;
        }
    }
}

export default new EmailService();
