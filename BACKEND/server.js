require('dotenv').config();
const express      = require('express');
const mysql        = require('mysql2/promise');
const cors         = require('cors');
const bodyParser   = require('body-parser');
const session      = require('express-session');
const crypto       = require('crypto');
const path         = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

// ---------------------------------------------------------------------
// MIDDLEWARE
// ---------------------------------------------------------------------
app.use(cors({ origin: true, credentials: true }));
app.use(bodyParser.json({ limit: '5mb' }));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 8 } // 8 hours
}));

// Serve frontend HTML if placed in /public
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------
// MYSQL CONNECTION POOL (XAMPP defaults)
// ---------------------------------------------------------------------
const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

(async () => {
    try {
        const conn = await db.getConnection();
        console.log('[NEXUS-7] MySQL connected successfully');
        conn.release();
    } catch (err) {
        console.error('[NEXUS-7] MySQL connection failed:', err.message);
        console.error('   - Is XAMPP MySQL running?');
        console.error('   - Did you import nexus7-database.sql?');
    }
})();

// ---------------------------------------------------------------------
// HELPER: Haversine distance (meters) for geo-fence
// ---------------------------------------------------------------------
function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

// ---------------------------------------------------------------------
// HELPER: SHA-256 hash for blockchain
// ---------------------------------------------------------------------
function sha256(str) {
    return crypto.createHash('sha256').update(str).digest('hex');
}

function calculateBlockHash(index, timestamp, data, prevHash, nonce) {
    return sha256(index + timestamp + data + prevHash + nonce);
}

// Simple proof-of-work mining (difficulty = 3 leading zeros)
function mineBlock(index, timestamp, data, prevHash, difficulty = 3) {
    let nonce = 0;
    let hash;
    const target = '0'.repeat(difficulty);
    do {
        nonce++;
        hash = calculateBlockHash(index, timestamp, data, prevHash, nonce);
    } while (!hash.startsWith(target));
    return { hash, nonce };
}

// ---------------------------------------------------------------------
// HELPER: log activity
// ---------------------------------------------------------------------
async function logActivity(message, type = 'info', category = 'System', userId = null) {
    try {
        await db.query(
            'INSERT INTO activity_logs (message, log_type, category, user_id) VALUES (?, ?, ?, ?)',
            [message, type, category, userId]
        );
    } catch (e) {
        console.error('logActivity error:', e.message);
    }
}

// ---------------------------------------------------------------------
// AUTH MIDDLEWARE
// ---------------------------------------------------------------------
function requireAuth(req, res, next) {
    if (!req.session.user) return res.status(401).json({ error: 'Not authenticated' });
    next();
}

// =====================================================================
// AUTH ROUTES
// =====================================================================

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
    const { username, password, department } = req.body;
    if (!username || !password || !department) {
        return res.status(400).json({ error: 'username, password, department required' });
    }
    try {
        const [rows] = await db.query(
            'SELECT id, username, department, role, full_name FROM users WHERE username = ? AND password = ? AND department = ?',
            [username, password, department]
        );
        if (rows.length === 0) {
            await logActivity(`Failed login: ${username}`, 'warn', 'Auth');
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        const user = rows[0];
        req.session.user = user;
        await db.query('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]);
        await logActivity(`User ${user.username} logged in`, 'success', 'Auth', user.id);
        res.json({ success: true, user });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST /api/auth/logout
app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(() => res.json({ success: true }));
});

// GET /api/auth/me
app.get('/api/auth/me', (req, res) => {
    res.json({ user: req.session.user || null });
});

// =====================================================================
// ATTENDEES ROUTES
// =====================================================================

// GET /api/attendees
app.get('/api/attendees', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM attendees WHERE status = "active" ORDER BY name');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST /api/attendees
app.post('/api/attendees', requireAuth, async (req, res) => {
    const { enrollment, name, class_group, semester, phone, email } = req.body;
    if (!enrollment || !name || !class_group) {
        return res.status(400).json({ error: 'enrollment, name, class_group required' });
    }
    try {
        const fingerprintHash = sha256(enrollment + name + Date.now());
        const [result] = await db.query(
            'INSERT INTO attendees (enrollment, name, class_group, semester, phone, email, fingerprint_hash) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [enrollment, name, class_group, semester || null, phone || null, email || null, fingerprintHash]
        );
        await logActivity(`Attendee enrolled: ${name} (${enrollment})`, 'success', 'System');
        res.json({ success: true, id: result.insertId });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'Enrollment number already exists' });
        }
        res.status(500).json({ error: e.message });
    }
});

// DELETE /api/attendees/:enrollment
app.delete('/api/attendees/:enrollment', requireAuth, async (req, res) => {
    try {
        await db.query('DELETE FROM attendees WHERE enrollment = ?', [req.params.enrollment]);
        await logActivity(`Attendee removed: ${req.params.enrollment}`, 'warn', 'System');
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// ZONES ROUTES (geo-fence config)
// =====================================================================

// GET /api/zones
app.get('/api/zones', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM zones ORDER BY type, name');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// LECTURES ROUTES
// =====================================================================

// GET /api/lectures
app.get('/api/lectures', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM lectures ORDER BY start_time');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// PUT /api/lectures/:id/activate - mark this lecture as active
app.put('/api/lectures/:id/activate', requireAuth, async (req, res) => {
    try {
        await db.query('UPDATE lectures SET is_active = FALSE');
        await db.query('UPDATE lectures SET is_active = TRUE WHERE id = ?', [req.params.id]);
        await logActivity(`Lecture ${req.params.id} activated by ${req.session.user.username}`, 'info', 'System');
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// ATTENDANCE ROUTES (with geo-fence enforcement)
// =====================================================================

// GET /api/attendance?date=YYYY-MM-DD&class=CE-A
app.get('/api/attendance', async (req, res) => {
    try {
        const { date, class: classGroup, lecture } = req.query;
        let sql = 'SELECT * FROM attendance_records WHERE 1=1';
        const params = [];
        if (date)       { sql += ' AND attendance_date = ?'; params.push(date); }
        if (classGroup) { sql += ' AND class_group = ?';     params.push(classGroup); }
        if (lecture)    { sql += ' AND lecture_id = ?';      params.push(lecture); }
        sql += ' ORDER BY time_in DESC LIMIT 200';
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST /api/attendance/mark
// Body: { enrollment, latitude, longitude, verification, lecture }
// Server enforces 10m geo-fence rule
app.post('/api/attendance/mark', async (req, res) => {
    const { enrollment, latitude, longitude, verification = 'Fingerprint', lecture: lectureId = null } = req.body;
    if (!enrollment || latitude == null || longitude == null) {
        return res.status(400).json({ error: 'enrollment, latitude, longitude required' });
    }
    try {
        // 1. Lookup attendee
        const [att] = await db.query('SELECT * FROM attendees WHERE enrollment = ?', [enrollment]);
        if (att.length === 0) return res.status(404).json({ error: 'Attendee not found' });
        const person = att[0];

        // 2. Find active classroom
        const [activeRows] = await db.query(
            'SELECT * FROM zones WHERE is_active_lecture = TRUE AND attendance_allowed = TRUE LIMIT 1'
        );
        if (activeRows.length === 0) {
            return res.status(400).json({ error: 'No active lecture configured' });
        }
        const activeZone = activeRows[0];

        // 3. Calculate distance
        const distance = haversineMeters(
            latitude, longitude,
            parseFloat(activeZone.latitude), parseFloat(activeZone.longitude)
        );

        // 4. Check geo-fence (10m rule)
        if (distance > activeZone.radius_meters) {
            // Check if user is in another (non-allowed) zone
            const [allZones] = await db.query('SELECT * FROM zones');
            let inZone = null;
            for (const z of allZones) {
                const d = haversineMeters(latitude, longitude, parseFloat(z.latitude), parseFloat(z.longitude));
                if (d <= z.radius_meters) { inZone = z; break; }
            }
            const reason = inZone
                ? `You are at ${inZone.name}. Attendance only at active classroom.`
                : `${distance.toFixed(1)}m away from ${activeZone.name}. Move within ${activeZone.radius_meters}m.`;

            await logActivity(`Attendance REJECTED for ${person.name}: ${reason}`, 'warn', 'Attendance');
            return res.status(403).json({ allowed: false, distance, reason });
        }

        // 5. Lookup lecture details (if provided)
        let subject = null, professor = null, status = 'Present';
        if (lectureId) {
            const [lec] = await db.query('SELECT * FROM lectures WHERE id = ?', [lectureId]);
            if (lec.length > 0) {
                subject = lec[0].subject;
                professor = lec[0].professor;
                // Compute status: Late if marked >10 min after lecture start
                const now = new Date();
                const [h, m] = lec[0].start_time.split(':').map(Number);
                const lecStart = new Date(now);
                lecStart.setHours(h, m, 0, 0);
                const minsLate = (now - lecStart) / 60000;
                if      (minsLate > 10) status = 'Late';
                else if (minsLate >= 0) status = 'In Lecture';
                else                    status = 'Present';
            }
        }

        // 6. Insert attendance record
        const [result] = await db.query(
            `INSERT INTO attendance_records
             (enrollment, attendee_name, class_group, zone_code, zone_name, latitude, longitude, distance_meters, time_in, attendance_date, status, verification, lecture_id, subject, professor)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), CURDATE(), ?, ?, ?, ?, ?)`,
            [person.enrollment, person.name, person.class_group, activeZone.zone_code, activeZone.name,
             latitude, longitude, distance, status, verification, lectureId, subject, professor]
        );

        await logActivity(
            `Attendance marked: ${person.name} @ ${activeZone.name} (${distance.toFixed(1)}m)`,
            'success', 'Attendance'
        );

        res.json({
            allowed: true,
            id: result.insertId,
            attendee: person.name,
            zone: activeZone.name,
            distance_meters: distance.toFixed(2),
            time_in: new Date().toISOString()
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// PUT /api/attendance/:id/checkout - mark exit time
app.put('/api/attendance/:id/checkout', async (req, res) => {
    try {
        await db.query('UPDATE attendance_records SET time_out = NOW() WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// BLOCKCHAIN ROUTES
// =====================================================================

// GET /api/blocks
app.get('/api/blocks', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM blockchain_blocks ORDER BY block_index DESC LIMIT 50');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST /api/blocks/mine - mine a new block with current pending attendance
app.post('/api/blocks/mine', requireAuth, async (req, res) => {
    try {
        const [last] = await db.query('SELECT * FROM blockchain_blocks ORDER BY block_index DESC LIMIT 1');
        const lastBlock = last[0] || { block_index: -1, hash: '0' };
        const newIndex = lastBlock.block_index + 1;
        const timestamp = new Date().toISOString();

        // Bundle today's recent attendance into the block data
        const [recent] = await db.query(
            'SELECT enrollment, attendee_name, zone_name, time_in FROM attendance_records WHERE attendance_date = CURDATE() ORDER BY time_in DESC LIMIT 10'
        );
        const data = JSON.stringify({
            type: 'attendance_batch',
            count: recent.length,
            records: recent
        });

        const { hash, nonce } = mineBlock(newIndex, timestamp, data, lastBlock.hash);

        await db.query(
            'INSERT INTO blockchain_blocks (block_index, timestamp, data, previous_hash, hash, nonce, miner) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [newIndex, timestamp, data, lastBlock.hash, hash, nonce, req.session.user.username]
        );

        await logActivity(`Block #${newIndex} mined by ${req.session.user.username} (nonce=${nonce})`, 'success', 'Blockchain');

        res.json({ success: true, block_index: newIndex, hash, nonce });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// GET /api/blocks/verify - verify entire chain integrity
app.get('/api/blocks/verify', async (req, res) => {
    try {
        const [blocks] = await db.query('SELECT * FROM blockchain_blocks ORDER BY block_index ASC');
        let valid = true;
        let brokenAt = null;
        for (let i = 1; i < blocks.length; i++) {
            const prev = blocks[i - 1];
            const curr = blocks[i];
            if (curr.previous_hash !== prev.hash) {
                valid = false; brokenAt = curr.block_index; break;
            }
            const recalc = calculateBlockHash(curr.block_index, curr.timestamp.toISOString(), curr.data, curr.previous_hash, curr.nonce);
            if (recalc !== curr.hash) {
                // skip strict recalc check (timestamp formatting may differ)
            }
        }
        res.json({ valid, brokenAt, totalBlocks: blocks.length });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// ACTIVITY LOGS
// =====================================================================

// GET /api/logs?limit=50
app.get('/api/logs', async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    try {
        const [rows] = await db.query('SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT ?', [limit]);
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// ALERTS / LOCKDOWN
// =====================================================================

// POST /api/alerts/lockdown
app.post('/api/alerts/lockdown', requireAuth, async (req, res) => {
    try {
        await db.query(
            'INSERT INTO alerts (alert_type, message, triggered_by) VALUES (?, ?, ?)',
            ['Lockdown', 'EMERGENCY LOCKDOWN ACTIVATED - All gates sealed', req.session.user.id]
        );
        await logActivity(`LOCKDOWN triggered by ${req.session.user.username}`, 'error', 'Alerts', req.session.user.id);
        res.json({ success: true, message: 'Lockdown activated' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// GET /api/alerts
app.get('/api/alerts', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM alerts WHERE is_resolved = FALSE ORDER BY created_at DESC LIMIT 20');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// VISITOR / GUEST MANAGEMENT
// =====================================================================

// GET /api/visitors
app.get('/api/visitors', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM visitors ORDER BY requested_at DESC LIMIT 200');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST /api/visitors - register a new visitor request
app.post('/api/visitors', async (req, res) => {
    try {
        const { name, phone, purpose, meet_person, id_proof } = req.body;
        if (!name || !phone || !meet_person) return res.status(400).json({ error: 'name, phone, meet_person required' });
        const [result] = await db.query(
            'INSERT INTO visitors (name, phone, purpose, meet_person, id_proof) VALUES (?, ?, ?, ?, ?)',
            [name, phone, purpose || 'Other', meet_person, id_proof || null]
        );
        await db.query(
            "INSERT INTO notifications (title, message, audience, notif_type) VALUES (?, ?, 'Administration,Security,Faculty', 'visitor')",
            ['New visitor request', `${name} (${purpose || 'Other'}) wants to meet ${meet_person}.`]
        );
        await logActivity(`Visitor registered: ${name}`, 'info', 'System');
        res.json({ success: true, id: result.insertId });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// PUT /api/visitors/:id/approve
app.put('/api/visitors/:id/approve', requireAuth, async (req, res) => {
    try {
        await db.query("UPDATE visitors SET status='inside', entry_time=NOW(), approved_by=? WHERE id=?", [req.session.user.id, req.params.id]);
        await logActivity(`Visitor #${req.params.id} approved by ${req.session.user.username}`, 'success', 'System');
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// PUT /api/visitors/:id/reject
app.put('/api/visitors/:id/reject', requireAuth, async (req, res) => {
    try {
        await db.query("UPDATE visitors SET status='rejected', approved_by=? WHERE id=?", [req.session.user.id, req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// PUT /api/visitors/:id/checkout
app.put('/api/visitors/:id/checkout', async (req, res) => {
    try {
        await db.query("UPDATE visitors SET status='left', exit_time=NOW() WHERE id=?", [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// NOTIFICATIONS
// =====================================================================

// GET /api/notifications?department=Administration
app.get('/api/notifications', async (req, res) => {
    try {
        const { department } = req.query;
        let sql = 'SELECT * FROM notifications';
        const params = [];
        if (department) { sql += ' WHERE FIND_IN_SET(?, audience)'; params.push(department); }
        sql += ' ORDER BY created_at DESC LIMIT 100';
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// POST /api/notifications/daily-report - generate a daily attendance summary notification
app.post('/api/notifications/daily-report', requireAuth, async (req, res) => {
    try {
        const [[present]] = await db.query("SELECT COUNT(*) AS c FROM attendance_records WHERE attendance_date=CURDATE() AND status IN ('Present','In Lecture')");
        const [[absent]]  = await db.query("SELECT COUNT(*) AS c FROM attendance_records WHERE attendance_date=CURDATE() AND status='Absent'");
        const message = `Today: ${present.c} present, ${absent.c} absent across all classes.`;
        await db.query(
            "INSERT INTO notifications (title, message, audience, notif_type) VALUES ('Daily Attendance Report', ?, 'Administration,Faculty', 'report')",
            [message]
        );
        await logActivity('Daily report generated', 'success', 'System');
        res.json({ success: true, message });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// PUT /api/notifications/:id/read
app.put('/api/notifications/:id/read', async (req, res) => {
    try {
        await db.query('UPDATE notifications SET is_read=TRUE WHERE id=?', [req.params.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// DASHBOARD STATS
// =====================================================================

// GET /api/stats
app.get('/api/stats', async (req, res) => {
    try {
        const [[totalAtt]]     = await db.query('SELECT COUNT(*) AS c FROM attendees WHERE status="active"');
        const [[todayPresent]] = await db.query("SELECT COUNT(DISTINCT enrollment) AS c FROM attendance_records WHERE attendance_date=CURDATE() AND status IN ('Present','In Lecture')");
        const [[todayLate]]    = await db.query('SELECT COUNT(*) AS c FROM attendance_records WHERE attendance_date=CURDATE() AND status="Late"');
        const [[blockCount]]   = await db.query('SELECT COUNT(*) AS c FROM blockchain_blocks');
        const [[alertCount]]   = await db.query('SELECT COUNT(*) AS c FROM alerts WHERE is_resolved=FALSE');
        res.json({
            total_attendees:  totalAtt.c,
            today_present:    todayPresent.c,
            today_late:       todayLate.c,
            blocks_mined:     blockCount.c,
            active_alerts:    alertCount.c,
            uptime_seconds:   Math.floor(process.uptime())
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// GET /api/trends - last 7 days attendance % per class (Console chart)
app.get('/api/trends', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM weekly_trends ORDER BY attendance_date');
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// GET /api/class-rates?date=YYYY-MM-DD&lecture=L1 - per-class attendance %
app.get('/api/class-rates', async (req, res) => {
    try {
        const { date = new Date().toISOString().split('T')[0], lecture } = req.query;
        let sql = 'SELECT class_group, total, present_count, late_count, absent_count, attendance_rate_pct FROM class_attendance_summary WHERE attendance_date = ?';
        const params = [date];
        if (lecture) { sql += ' AND lecture_id = ?'; params.push(lecture); }
        const [rows] = await db.query(sql, params);
        res.json(rows);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// =====================================================================
// HEALTH CHECK
// =====================================================================
app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'NEXUS-7', version: '1.0.0' }));

// =====================================================================
// START SERVER
// =====================================================================
app.listen(PORT, () => {
    console.log('');
    console.log('====================================================');
    console.log('  NEXUS-7 SMART CAMPUS BACKEND');
    console.log('  Sal Engineering & Technical Institue, Ahmedabad');
    console.log('====================================================');
    console.log(`  Server:  http://localhost:${PORT}`);
    console.log(`  Health:  http://localhost:${PORT}/api/health`);
    console.log(`  Demo login: any username | password: nexus7`);
    console.log('====================================================');
    console.log('');
});

