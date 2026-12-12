const express = require('express');
const cors = require('cors');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;
// A signing key is required in production. Do not use a hard-coded production
// fallback: it would allow forged sessions on a deployed site.
const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV !== 'production'
    ? 'local-development-secret-change-me'
    : null);

// Registration documents are not persisted by this application. Memory storage
// keeps the serverless function compatible with Vercel's ephemeral filesystem.
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cache-Control']
}));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ limit: '15mb', extended: true }));
app.use(cookieParser());

// Serve static frontend assets locally with HTML extension support
const frontendPath = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendPath, { extensions: ['html'] }));

const MONGO_URI = process.env.MONGODB_URI;
let databaseConnection = Promise.resolve(null);
if (MONGO_URI) {
    databaseConnection = mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 })
        .then(() => console.log('Connected to MongoDB Atlas.'))
        .catch(() => {
            console.error('MongoDB connection failed; using temporary in-memory storage.');
            return null;
        });
} else {
    console.warn('MONGODB_URI is not set; using temporary in-memory storage.');
}

const userSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, required: true }
}, { timestamps: true });

const appointmentSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    phoneVerified: { type: Boolean, default: false },
    email: String,
    problem: String,
    requestedSlot: String,
    status: { type: String, default: 'PENDING' }
}, { timestamps: true });

const reviewSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    treatment: { type: String, required: true },
    review: { type: String, required: true },
    recommend: { type: Boolean, default: true },
    date: { type: String }
}, { timestamps: true });

const User = mongoose.models.User || mongoose.model('User', userSchema);
const Appointment = mongoose.models.Appointment || mongoose.model('Appointment', appointmentSchema);
const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);

const photoSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    caption: { type: String, required: true },
    category: { type: String, default: 'Clinic Facility' },
    imageUrl: { type: String, required: true },
    uploadedBy: { type: String, default: 'Dr. Subhajit Mukherjee' },
    date: { type: String }
}, { timestamps: true });

const Photo = mongoose.models.Photo || mongoose.model('Photo', photoSchema);

const databaseIsReady = () => mongoose.connection.readyState === 1;

const requireDoctor = (req, res, next) => {
    if (!JWT_SECRET) return res.status(503).json({ message: 'Server authentication is not configured.' });
    try {
        const token = req.cookies.auth_token;
        if (!token) return res.status(401).json({ message: 'Please sign in first.' });
        const { role } = jwt.verify(token, JWT_SECRET);
        if (role !== 'doctor') return res.status(403).json({ message: 'Doctor access is required.' });
        return next();
    } catch {
        return res.status(401).json({ message: 'Please sign in again.' });
    }
};

// Firebase Phone Auth Runtime Config & Cryptographic Token Verification
let cachedFirebaseCerts = null;
let cachedFirebaseCertsExpiry = 0;

async function getFirebasePublicCerts() {
    if (cachedFirebaseCerts && Date.now() < cachedFirebaseCertsExpiry) {
        return cachedFirebaseCerts;
    }
    const response = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
    if (!response.ok) {
        throw new Error('Unable to fetch Google Firebase public keys.');
    }
    const certs = await response.json();
    const cacheHeader = response.headers.get('cache-control') || '';
    const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/);
    const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
    cachedFirebaseCerts = certs;
    cachedFirebaseCertsExpiry = Date.now() + maxAgeSeconds * 1000;
    return certs;
}

async function verifyFirebasePhoneToken(idToken, expectedPhone10) {
    if (!idToken || typeof idToken !== 'string') {
        throw new Error('Mobile OTP verification token missing.');
    }
    const decodedComplete = jwt.decode(idToken, { complete: true });
    const kid = decodedComplete?.header?.kid;
    if (!kid) {
        throw new Error('Invalid Firebase verification token header.');
    }

    const certs = await getFirebasePublicCerts();
    const publicKey = certs[kid];
    if (!publicKey) {
        throw new Error('Matching Google Firebase certificate not found.');
    }

    const decoded = jwt.verify(idToken, publicKey, { algorithms: ['RS256'] });
    const configuredProjectId = process.env.FIREBASE_PROJECT_ID || 'phisyo-therapy-website';
    if (decoded.aud !== configuredProjectId) {
        throw new Error('Firebase project mismatch.');
    }
    if (!decoded.aud || decoded.iss !== `https://securetoken.google.com/${decoded.aud}`) {
        throw new Error('Invalid Firebase token issuer.');
    }

    const tokenPhone10 = String(decoded.phone_number || '').replace(/\D/g, '').slice(-10);
    if (!tokenPhone10 || tokenPhone10 !== expectedPhone10) {
        throw new Error('Verified phone number does not match the entered number.');
    }
    return decoded;
}

app.get('/api/config/firebase', (req, res) => {
    const config = {
        apiKey: process.env.FIREBASE_API_KEY || '',
        authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
        projectId: process.env.FIREBASE_PROJECT_ID || '',
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
        messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
        appId: process.env.FIREBASE_APP_ID || ''
    };
    const configured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
    return res.json({ configured, config: configured ? config : null });
});

// In-memory fallback for local development when MONGODB_URI is not configured
const registeredUsers = [];
(async () => {
    try {
        const docPassword = await bcrypt.hash('Doctor@123', 10);
        registeredUsers.push({
            name: 'Dr. Subhajit Mukherjee',
            email: 'subhajitmukherjee.physio@gmail.com',
            password: docPassword,
            role: 'doctor'
        });
        registeredUsers.push({
            name: 'Dr. Subhajit Mukherjee',
            email: 'doctor@clinic.com',
            password: docPassword,
            role: 'doctor'
        });
        const patientPassword = await bcrypt.hash('Patient@123', 10);
        registeredUsers.push({
            name: 'Demo Patient',
            email: 'patient@clinic.com',
            password: patientPassword,
            role: 'patient'
        });
    } catch (err) {
        console.error('Error pre-seeding demo users:', err);
    }
})();

const appointments = [{
    id: '101',
    name: 'A. Pakhira',
    phone: '+91 76794 42194',
    email: 'pakhira@example.com',
    problem: 'Sports Injury Recovery',
    requestedSlot: 'Mon 10:00 AM',
    status: 'PENDING'
}, {
    id: '100',
    name: 'Modhurima Di',
    phone: '+91 98765 43210',
    email: 'modhurima@example.com',
    problem: 'Post-Surgery Lumbar Decompression Rehab',
    requestedSlot: '18 Jan 2026 11:00 AM',
    status: 'APPROVED'
}];

const reviews = [];

const clinicPhotos = [
    {
        id: 'photo-1',
        title: 'Doctor Consultation & Diagnosis Desk',
        category: 'Clinic Facility',
        caption: 'Dr. Subhajit Mukherjee, PT at his clinical evaluation and diagnostic desk at Roy PhysioCare, conducting comprehensive 1-on-1 patient consultations and range-of-motion assessments.',
        imageUrl: 'image/dr_subhajit_mukherjee.jpg',
        uploadedBy: 'Dr. Subhajit Mukherjee',
        date: '10 Oct 2026'
    },
    {
        id: 'photo-2',
        title: 'Myofascial Decompression & Back Cupping',
        category: 'Equipment & Modalities',
        caption: 'Clinical vacuum cupping therapy performed by Dr. Subhajit Mukherjee to relieve severe lumbar spasm, decompress deep fascia, and promote accelerated microcirculation.',
        imageUrl: 'image/cupping_therapy.jpg',
        uploadedBy: 'Dr. Subhajit Mukherjee',
        date: '10 Oct 2026'
    },
    {
        id: 'photo-3',
        title: 'Spinal Mobility & Wall Bar Posture Therapy',
        category: 'Spine & Neuro Rehab',
        caption: 'Targeted spinal realignment and active posture rehabilitation using clinical wall bars and resistance straps for chronic back, scoliosis, and postural imbalance.',
        imageUrl: 'image/posture_wallbar.png',
        uploadedBy: 'Dr. Subhajit Mukherjee',
        date: '10 Oct 2026'
    },
    {
        id: 'photo-4',
        title: 'Post-Surgical Treadmill Gait & Joint Rehab',
        category: 'Spine & Neuro Rehab',
        caption: 'Dr. Subhajit Mukherjee assisting a patient with supervised gait training, joint stability, and treadmill rehabilitation following surgery and joint replacement.',
        imageUrl: 'image/treadmill_rehab.png',
        uploadedBy: 'Dr. Subhajit Mukherjee',
        date: '10 Oct 2026'
    },
    {
        id: 'photo-5',
        title: 'Sports Rehabilitation & Coordination Agility Drills',
        category: 'Sports Therapy',
        caption: 'Floor agility ladder and neuromuscular coordination training session in clinic to restore dynamic footwork, joint stability, and athletic confidence.',
        imageUrl: 'image/agility_ladder.png',
        uploadedBy: 'Dr. Subhajit Mukherjee',
        date: '10 Oct 2026'
    },
    {
        id: 'photo-6',
        title: 'Balance & Gait Agility Cone Training',
        category: 'Spine & Neuro Rehab',
        caption: 'Dynamic cone stepping drills supervised by Dr. Subhajit Mukherjee for fall prevention, senior mobility enhancement, and neurological gait restoration.',
        imageUrl: 'image/balance_training.png',
        uploadedBy: 'Dr. Subhajit Mukherjee',
        date: '10 Oct 2026'
    },
    {
        id: 'photo-7',
        title: 'Targeted Knee Joint Decompression Cupping',
        category: 'Equipment & Modalities',
        caption: 'Clinical multi-cup vacuum decompression applied around the knee joint to reduce chronic inflammation, joint stiffness, and accelerate healing in osteoarthritis and meniscus issues.',
        imageUrl: 'image/knee_cupping.jpg',
        uploadedBy: 'Dr. Subhajit Mukherjee',
        date: '10 Oct 2026'
    }
];

app.post('/api/auth/register', upload.any(), async (req, res) => {
    const { email, password, name, role } = req.body;
    if (!email || !password || !name || !role) {
        return res.status(400).json({ message: 'Email, password, name, and role are required.' });
    }
    const normalizedEmail = (email || '').toLowerCase().trim();
    await databaseConnection;
    if (databaseIsReady()) {
        try {
            if (await User.exists({ email: normalizedEmail })) {
                return res.status(400).json({ message: 'User already exists.' });
            }
            await User.create({ email: normalizedEmail, password: await bcrypt.hash(password, 10), name, role });
            return res.status(201).json({ success: true, message: 'Registration successful!' });
        } catch (error) {
            if (error.code === 11000) return res.status(400).json({ message: 'User already exists.' });
            return res.status(500).json({ message: 'Unable to create user.' });
        }
    }

    if (registeredUsers.some(u => u.email === normalizedEmail)) {
        return res.status(400).json({ message: 'User already exists.' });
    }

    registeredUsers.push({ email: normalizedEmail, password: await bcrypt.hash(password, 10), name, role });
    return res.status(201).json({ success: true, message: 'Registration successful!' });
});

app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
    if (!JWT_SECRET) {
        return res.status(503).json({
            message: 'Server authentication is not configured. Add JWT_SECRET to the deployment environment variables.'
        });
    }
    const normalizedEmail = (email || '').toLowerCase().trim();
    await databaseConnection;
    const user = databaseIsReady()
        ? await User.findOne({ email: normalizedEmail }).lean()
        : registeredUsers.find(candidate => candidate.email === normalizedEmail);

    if (!user || !(await bcrypt.compare(password || '', user.password))) {
        return res.status(401).json({ message: 'Invalid credentials.' });
    }
    const token = jwt.sign({ role: user.role, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '24h' });
    res.cookie('auth_token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 24 * 60 * 60 * 1000
    });
    return res.json({ success: true, role: user.role, name: user.name });
});

app.post('/api/auth/logout', (req, res) => {
    res.clearCookie('auth_token', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/'
    });
    return res.json({ success: true, message: 'Logged out successfully.' });
});

app.get('/api/auth/check-role', (req, res) => {
    const token = req.cookies.auth_token;
    if (!token || !JWT_SECRET) return res.status(401).json({ role: null });

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        return res.json({ role: decoded.role, name: decoded.name || null });
    } catch {
        return res.status(401).json({ role: null });
    }
});

app.post('/api/appointments', async (req, res) => {
    const { name, phone, email, date, time, message, firebaseIdToken } = req.body;
    if (!name || !phone || !date) {
        return res.status(400).json({ message: 'Name, phone number, and date are required.' });
    }

    const cleanedPhone = String(phone).replace(/\D/g, '').slice(-10);
    if (cleanedPhone.length !== 10) {
        return res.status(400).json({ message: 'Please provide a valid 10-digit mobile number.' });
    }

    try {
        await verifyFirebasePhoneToken(firebaseIdToken, cleanedPhone);
    } catch (err) {
        return res.status(401).json({ message: err.message || 'Mobile OTP verification required.' });
    }

    await databaseConnection;
    const appointment = {
        id: String(Date.now()),
        name: name.trim(),
        phone: `+91 ${cleanedPhone}`,
        phoneVerified: true,
        email: email ? email.trim() : '',
        problem: message ? message.trim() : 'General consultation',
        requestedSlot: `${date}${time ? ` ${time}` : ''}`,
        status: 'PENDING'
    };
    if (databaseIsReady()) {
        return Appointment.create(appointment)
            .then(() => res.status(201).json({ success: true }))
            .catch(() => res.status(500).json({ message: 'Unable to save appointment.' }));
    }
    appointments.unshift(appointment);
    return res.status(201).json({ success: true });
});

app.get('/api/admin/appointments', requireDoctor, async (req, res) => {
    await databaseConnection;
    if (databaseIsReady()) return res.json(await Appointment.find({ status: 'PENDING' }).sort({ createdAt: -1 }).lean());
    return res.json(appointments.filter(appointment => appointment.status === 'PENDING'));
});

app.get('/api/admin/history', requireDoctor, async (req, res) => {
    await databaseConnection;
    if (databaseIsReady()) {
        return res.json(await Appointment.find({ status: { $ne: 'PENDING' } }).sort({ updatedAt: -1 }).lean());
    }
    return res.json(appointments.filter(appointment => appointment.status !== 'PENDING'));
});

app.patch('/api/appointments/:id', requireDoctor, async (req, res) => {
    await databaseConnection;
    const { status } = req.body;
    if (!status) return res.status(400).json({ message: 'Status is required.' });

    if (databaseIsReady()) {
        const appointment = await Appointment.findOneAndUpdate(
            { id: req.params.id }, { status }, { new: true }
        );
        if (!appointment) return res.status(404).json({ message: 'Appointment not found.' });
        return res.json({ success: true, appointment });
    }
    const appointment = appointments.find(candidate => candidate.id === req.params.id);
    if (!appointment) return res.status(404).json({ message: 'Appointment not found.' });

    appointment.status = status;
    return res.json({ success: true, appointment });
});

// Reviews API
app.get('/api/reviews', async (req, res) => {
    await databaseConnection;
    if (databaseIsReady()) {
        try {
            await Review.deleteMany({ id: { $in: ['rev-1', 'rev-2', 'rev-3', 'rev-4'] } });
            const list = await Review.find().sort({ createdAt: -1 }).lean();
            return res.json(list);
        } catch {
            return res.status(500).json({ message: 'Unable to load reviews.' });
        }
    }
    return res.json(reviews);
});

app.post('/api/reviews', async (req, res) => {
    const { name, rating, treatment, review, recommend } = req.body;
    if (!name || !rating || !treatment || !review) {
        return res.status(400).json({ message: 'Name, rating, treatment, and review message are required.' });
    }

    const newReview = {
        id: 'rev-' + Date.now(),
        name: name.trim(),
        rating: Math.max(1, Math.min(5, Number(rating) || 5)),
        treatment: treatment.trim(),
        review: review.trim(),
        recommend: recommend !== false,
        date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    };

    await databaseConnection;
    if (databaseIsReady()) {
        try {
            const created = await Review.create(newReview);
            return res.status(201).json({ success: true, review: created });
        } catch {
            return res.status(500).json({ message: 'Unable to save review.' });
        }
    }

    reviews.unshift(newReview);
    return res.status(201).json({ success: true, review: newReview });
});

// Clinic & Therapy Photos API
app.get('/api/photos', async (req, res) => {
    await databaseConnection;
    if (databaseIsReady()) {
        try {
            await Photo.deleteMany({ imageUrl: { $regex: 'unsplash.com', $options: 'i' } });
            const list = await Photo.find().sort({ createdAt: -1 }).lean();
            if (list && list.length > 0) {
                return res.json(list);
            }
            await Photo.insertMany(clinicPhotos);
            return res.json(clinicPhotos);
        } catch {
            return res.status(500).json({ message: 'Unable to load clinic photos.' });
        }
    }
    return res.json(clinicPhotos);
});

app.post('/api/photos', async (req, res) => {
    const { title, caption, category, imageUrl, uploadedBy } = req.body;
    if (!title || !caption || !imageUrl) {
        return res.status(400).json({ message: 'Title, caption, and photo image are required.' });
    }

    const newPhoto = {
        id: 'photo-' + Date.now(),
        title: title.trim(),
        caption: caption.trim(),
        category: (category || 'Clinic Facility').trim(),
        imageUrl: imageUrl.trim(),
        uploadedBy: (uploadedBy || 'Dr. Subhajit Mukherjee').trim(),
        date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    };

    await databaseConnection;
    if (databaseIsReady()) {
        try {
            const created = await Photo.create(newPhoto);
            return res.status(201).json({ success: true, photo: created });
        } catch {
            return res.status(500).json({ message: 'Unable to save photo.' });
        }
    }

    clinicPhotos.unshift(newPhoto);
    return res.status(201).json({ success: true, photo: newPhoto });
});

// Patient Portal Records (Verified via Firebase Phone Auth)

const patientRecords = [
    {
        id: 'RPC-PAT-2026-100',
        name: 'Modhurima Di',
        phone: '9876543210',
        age: 46,
        gender: 'Female',
        checkupDate: '18 Jan 2026',
        nextVisit: '25 Jan 2026',
        diagnosis: 'Post-Surgery Lumbar Decompression Rehab & Sciatica Relief',
        medicines: [
            {
                name: 'Pregabalin + Methylcobalamin (75mg)',
                dosage: '1 Capsule at Bedtime',
                duration: '15 Days',
                notes: 'Nerve decompression, tingling relief, and neuro-recovery'
            },
            {
                name: 'Glucosamine Sulfate + Collagen Peptides',
                dosage: '1 Sachet in water after breakfast',
                duration: '30 Days',
                notes: 'Spinal cartilage nourishing and connective tissue repair'
            },
            {
                name: 'Thiocolchicoside (4mg)',
                dosage: '1 Tablet SOS (Only when acute muscle spasm occurs)',
                duration: '5 Days Max',
                notes: 'Centrally-acting skeletal muscle relaxation'
            },
            {
                name: 'Dynapar QPS Pain Relief Solution',
                dosage: 'Apply gently over lower back twice daily',
                duration: 'As needed',
                notes: 'Non-steroidal local transdermal anti-inflammatory'
            }
        ],
        exercises: [
            'Pelvic Tilts & Core Deep Bracing (10 reps x 2 sets daily)',
            'Prone Lumbar Cobra Extension (Hold 5 secs x 10 reps)',
            'Treadmill Assisted Gait Training (15 mins under clinical supervision)',
            'Wall-Bar Spinal Realignment & Traction Stretches (Supervised)',
            'Gentle Piriformis & Hamstring Stretches (Hold 20 secs x 3 sets)'
        ],
        precautions: 'Strictly avoid lifting weights over 5kg. Maintain ergonomic lumbar support while seated. Do not forward bend with straight legs.',
        visits: [
            {
                date: '18 Jan 2026, 11:00 AM',
                title: 'Initial Post-Surgical Clinical Evaluation',
                notes: 'Evaluated post-decompression mobility, lumbar active ROM, and gait balance. Commenced manual mobilization and treadmill support.'
            },
            {
                date: '21 Jan 2026, 11:00 AM',
                title: 'Session 2: Manual Mobilization & Wall Bars',
                notes: 'Applied spinal mobilization, myofascial decompression cupping, and core stabilizers. Patient reported 40% reduction in morning stiffness.'
            },
            {
                date: '25 Jan 2026, 11:00 AM',
                title: 'Session 3: Scheduled Follow-up',
                notes: 'Planned neurorehab reassessment and progression to dynamic agility exercises.'
            }
        ],
        billing: {
            consultationFee: 800,
            therapySessions: 3500,
            totalAmount: 4300,
            paidAmount: 4300,
            paymentStatus: 'PAID IN FULL',
            paymentDate: '18 Jan 2026',
            paymentMethod: 'UPI / Google Pay',
            receiptNo: 'RPC-REC-2026-108'
        }
    },
    {
        id: 'RPC-PAT-2026-101',
        name: 'A. Pakhira',
        phone: '7679442194',
        age: 28,
        gender: 'Male',
        checkupDate: '12 Jan 2026',
        nextVisit: '19 Jan 2026',
        diagnosis: 'Sports Ankle Inversion Sprain & ATFL Ligament Rehabilitation',
        medicines: [
            {
                name: 'Aceclofenac + Paracetamol (100mg/325mg)',
                dosage: '1 Tablet twice daily after food',
                duration: '5 Days',
                notes: 'Acute anti-inflammatory and pain control'
            },
            {
                name: 'Enzyme Chymoral Forte',
                dosage: '1 Tablet 3 times daily before food',
                duration: '5 Days',
                notes: 'Reduces soft-tissue edema and localized swelling'
            },
            {
                name: 'Joint Calcium + Vitamin D3 (60,000 IU)',
                dosage: '1 Dose weekly for 4 weeks',
                duration: '4 Weeks',
                notes: 'Bone and ligament healing support'
            }
        ],
        exercises: [
            'Ankle Alphabet Drills & Active Plantar/Dorsiflexion (3 times daily)',
            'Theraband Resistance Inversion / Eversion (15 reps x 3 sets)',
            'Coordination Agility Ladder Stepping Drills (In-clinic session)',
            'Single-Leg Balance Board Wobble Drills (Hold 30 secs x 5 sets)',
            'Cryotherapy / Ice Compression Pack (15 mins after drills)'
        ],
        precautions: 'Wear supportive ankle compression brace during walking drills. Avoid running or high-impact jumping until clinical clearance.',
        visits: [
            {
                date: '12 Jan 2026, 10:00 AM',
                title: 'Acute Sports Injury Evaluation',
                notes: 'Diagnosed grade-2 ATFL sprain. Administered therapeutic ultrasound and soft-tissue mobilization.'
            },
            {
                date: '15 Jan 2026, 10:00 AM',
                title: 'Session 2: Agility & Balance Restoration',
                notes: 'Agility ladder drills and resistance training. Swelling reduced by 70%.'
            },
            {
                date: '19 Jan 2026, 10:00 AM',
                title: 'Session 3: Return-to-Sport Assessment',
                notes: 'Scheduled biomechanical functional test.'
            }
        ],
        billing: {
            consultationFee: 800,
            therapySessions: 2400,
            totalAmount: 3200,
            paidAmount: 3200,
            paymentStatus: 'PAID IN FULL',
            paymentDate: '12 Jan 2026',
            paymentMethod: 'Credit Card (Online)',
            receiptNo: 'RPC-REC-2026-109'
        }
    }
];

// Patient Portal Routes (Real Firebase Phone Auth Verification Only)
app.post('/api/patient/verify-firebase', async (req, res) => {
    const { phone, idToken } = req.body;
    if (!phone || !idToken) {
        return res.status(400).json({ message: 'Mobile number and Firebase OTP verification token are required.' });
    }
    const cleaned = String(phone).replace(/\D/g, '').slice(-10);
    if (cleaned.length !== 10) {
        return res.status(400).json({ message: 'Please provide a valid 10-digit mobile number.' });
    }

    try {
        await verifyFirebasePhoneToken(idToken, cleaned);
    } catch (err) {
        return res.status(401).json({ message: err.message || 'Mobile OTP verification failed.' });
    }

    let patient = patientRecords.find(p => p.phone === cleaned);
    if (!patient) {
        await databaseConnection;
        let matchingAppt = appointments.find(a => (a.phone || '').replace(/\D/g, '').slice(-10) === cleaned);
        if (!matchingAppt && databaseIsReady()) {
            const dbAppts = await Appointment.find().sort({ createdAt: -1 }).lean();
            matchingAppt = dbAppts.find(a => (a.phone || '').replace(/\D/g, '').slice(-10) === cleaned);
        }

        const name = matchingAppt ? matchingAppt.name : `Patient (+91 ${cleaned.slice(0, 5)}***)`;
        const problem = matchingAppt ? matchingAppt.problem : 'Physiotherapy Examination & Movement Assessment';
        const date = matchingAppt ? matchingAppt.requestedSlot : new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

        patient = {
            id: 'RPC-PAT-' + cleaned.slice(-4),
            phone: cleaned,
            name: name,
            age: 35,
            gender: 'General',
            checkupDate: date,
            nextVisit: 'In 7 days for clinical re-assessment',
            diagnosis: problem,
            medicines: [
                {
                    name: 'Glucosamine Sulfate + Collagen Peptides',
                    dosage: '1 Sachet after breakfast daily',
                    duration: '30 Days',
                    notes: 'Joint nourishment & connective tissue recovery'
                },
                {
                    name: 'Targeted Deep Tissue Pain Solution',
                    dosage: 'Apply gently twice daily over affected area',
                    duration: '15 Days',
                    notes: 'Non-greasy transdermal relief'
                }
            ],
            exercises: [
                'Active Range of Motion Mobility Stretches (10 reps x 2 sets daily)',
                'Deep Core Stabilizers & Isometric Bracing (Hold 10 sec x 5 reps)',
                'Supervised Clinic Wall-Bar Exercises (Weekly)'
            ],
            precautions: 'Avoid continuous sitting for >45 minutes. Maintain good posture and hydration.',
            visits: [
                {
                    date: date,
                    title: 'Initial Clinical Physiotherapy Consultation',
                    notes: 'Conducted range of motion evaluation and prescribed active rehabilitation roadmap.'
                }
            ],
            billing: {
                consultationFee: 800,
                therapySessions: 0,
                totalAmount: 800,
                paidAmount: 800,
                paymentStatus: 'PAID IN FULL',
                paymentDate: date,
                paymentMethod: 'UPI / Online Transfer',
                receiptNo: 'RPC-REC-' + Date.now().toString().slice(-6)
            }
        };
        patientRecords.push(patient);
    }

    return res.json({
        success: true,
        message: 'Verified successfully via SMS OTP',
        patient
    });
});

app.get('/api/patient/records/:phone', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const cleaned = req.params.phone.replace(/\D/g, '').slice(-10);
    try {
        await verifyFirebasePhoneToken(token, cleaned);
    } catch {
        return res.status(401).json({ message: 'Valid OTP verification token is required.' });
    }
    const patient = patientRecords.find(p => p.phone === cleaned);
    if (!patient) return res.status(404).json({ message: 'Patient record not found.' });
    return res.json(patient);
});

// Non-API route fallback to frontend SPA/Static pages (compatible with Express 4 and 5)
app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
        return res.sendFile(path.join(frontendPath, 'index.html'));
    }
    next();
});

if (require.main === module) {
    app.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));
}

module.exports = app;
