import mongoose from 'mongoose';

const otpSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true
    },
    code: {
        type: String,
        required: true
    },
    type: {
        type: String,
        enum: ['signup', 'login'],
        required: true
    },
    createdAt: {
        type: Date,
        default: Date.now,
        expires: 600 // Automatically delete after 10 minutes (600 seconds)
    }
}, {
    timestamps: true
});

// Index for quick lookup of the latest OTP for an email
otpSchema.index({ email: 1, type: 1, createdAt: -1 });

const OTP = mongoose.model('OTP', otpSchema);

export default OTP;
