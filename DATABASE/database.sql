
-- =====================================================================
-- TABLE: attendance_records
-- =====================================================================
CREATE TABLE attendance_records (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    enrollment      VARCHAR(20) NOT NULL,
    attendee_name   VARCHAR(100) NOT NULL,
    class_group     VARCHAR(20) NOT NULL,
    zone_code       VARCHAR(20),
    zone_name       VARCHAR(100),
    latitude        DECIMAL(10,7),
    longitude       DECIMAL(10,7),
    distance_meters DECIMAL(6,2),
    time_in         DATETIME NOT NULL,
    time_out        DATETIME NULL,
    attendance_date DATE NOT NULL,
    status          ENUM('Present','Late','Absent','In Lecture','Spoof_Rejected') DEFAULT 'Present',
    verification    ENUM('Fingerprint','Face','Card','Manual') DEFAULT 'Fingerprint',
    lecture_id      VARCHAR(10),
    subject         VARCHAR(50),
    professor       VARCHAR(100),
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_enrollment (enrollment),
    INDEX idx_date (attendance_date),
    FOREIGN KEY (enrollment) REFERENCES attendees(enrollment) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =====================================================================
-- TABLE: lectures (class schedule with professor & subject)
-- =====================================================================
CREATE TABLE lectures (
    id              VARCHAR(10) PRIMARY KEY,
    start_time      TIME NOT NULL,
    end_time        TIME NOT NULL,
    professor       VARCHAR(100) NOT NULL,
    subject         VARCHAR(50) NOT NULL,
    class_group     VARCHAR(20) NOT NULL,
    zone_code       VARCHAR(20),
    is_active       BOOLEAN DEFAULT FALSE
) ENGINE=InnoDB;

-- =====================================================================
-- TABLE: blockchain_blocks (immutable attendance ledger)
-- =====================================================================
CREATE TABLE blockchain_blocks (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    block_index     INT NOT NULL,
    timestamp       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    data            TEXT NOT NULL,
    previous_hash   VARCHAR(64) NOT NULL,
    hash            VARCHAR(64) NOT NULL,
    nonce           INT DEFAULT 0,
    miner           VARCHAR(50),
    INDEX idx_block_index (block_index)
) ENGINE=InnoDB;

-- =====================================================================
-- TABLE: activity_logs (system audit trail)
-- =====================================================================
CREATE TABLE activity_logs (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    message         TEXT NOT NULL,
    log_type        ENUM('info','success','warn','error') DEFAULT 'info',
    category        ENUM('System','Auth','Attendance','Alerts','Blockchain','GeoFence') DEFAULT 'System',
    user_id         INT NULL,
    timestamp       DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_timestamp (timestamp),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- =====================================================================
-- TABLE: alerts (lockdowns, spoof attempts, emergencies)
-- =====================================================================
CREATE TABLE alerts (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    alert_type      ENUM('Lockdown','Spoof','Unauthorized','Emergency','Info') NOT NULL,
    message         TEXT NOT NULL,
    zone_code       VARCHAR(20),
    triggered_by    INT NULL,
    is_resolved     BOOLEAN DEFAULT FALSE,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    resolved_at     DATETIME NULL,
    FOREIGN KEY (triggered_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- =====================================================================
-- TABLE: visitors (guest / visitor management)
-- =====================================================================
CREATE TABLE visitors (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,
    phone           VARCHAR(15) NOT NULL,
    purpose         VARCHAR(50) NOT NULL,
    meet_person     VARCHAR(100) NOT NULL,
    id_proof        VARCHAR(50),
    status          ENUM('pending','inside','rejected','left') DEFAULT 'pending',
    audience        SET('Administration','Faculty','Security') NOT NULL,
    requested_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
    entry_time      DATETIME NULL,
    exit_time       DATETIME NULL,
    approved_by     INT NULL,
    FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- =====================================================================
-- TABLE: notifications (absence alerts, daily reports, visitor updates)
-- =====================================================================
CREATE TABLE notifications (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    title           VARCHAR(150) NOT NULL,
    message         TEXT NOT NULL,
    audience        SET('Administration','Faculty','Security','IT Cell','Student') NOT NULL,
    notif_type      ENUM('info','visitor','absence','report') DEFAULT 'info',
    is_read         BOOLEAN DEFAULT FALSE,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- =====================================================================
-- SAMPLE DATA — DEMO USERS
-- Default password for all demo users: nexus7
-- =====================================================================
INSERT INTO users (username, password, department, role, full_name, email) VALUES
('admin',     'nexus7', 'Administration', 'admin',    'Dr. R. K. Mehta',    'admin@sal.edu.in'),
('faculty1',  'nexus7', 'Faculty',        'operator', 'Prof. Anita Sharma', 'anita.s@sal.edu.in'),
('security1', 'nexus7', 'Security',       'operator', 'Mr. Suresh Patel',   'security@sal.edu.in'),
('it_admin',  'nexus7', 'IT Cell',        'admin',    'Mr. Karan Trivedi',  'it@sal.edu.in'),
('aarav.p',   'nexus7', 'Student',        'viewer',   'Aarav Patel',        'aarav.patel@sal.edu.in');

-- =====================================================================
-- SAMPLE DATA — STUDENTS / ATTENDEES
-- =====================================================================
INSERT INTO attendees (enrollment, name, class_group, semester, fingerprint_hash, phone) VALUES
('210010107001', 'Aarav Patel',     'CE-A', 6, 'fp_hash_aarav_001',   '9825010001'),
('210010107002', 'Diya Shah',       'CE-A', 6, 'fp_hash_diya_002',    '9825010002'),
('210010107003', 'Vivaan Mehta',    'CE-A', 6, 'fp_hash_vivaan_003',  '9825010003'),
('210010107004', 'Ananya Desai',    'CE-A', 6, 'fp_hash_ananya_004',  '9825010004'),
('210010107005', 'Arjun Joshi',     'CE-B', 6, 'fp_hash_arjun_005',   '9825010005'),
('210010107006', 'Saanvi Trivedi',  'CE-B', 6, 'fp_hash_saanvi_006',  '9825010006'),
('210010107007', 'Reyansh Pandya',  'CE-B', 6, 'fp_hash_reyansh_007', '9825010007'),
('210010116001', 'Ishaan Vyas',     'IT',   4, 'fp_hash_ishaan_008',  '9825010008'),
('210010116002', 'Myra Bhatt',      'IT',   4, 'fp_hash_myra_009',    '9825010009'),
('210010116003', 'Kabir Raval',     'IT',   4, 'fp_hash_kabir_010',   '9825010010');

-- =====================================================================
-- SAMPLE DATA — CAMPUS ZONES (real Sal Engineering & Technical Institue, Ahmedabad coordinates)
-- =====================================================================
INSERT INTO zones (zone_code, name, type, latitude, longitude, radius_meters, attendance_allowed, is_active_lecture) VALUES
('A301',    'Academic Block A - Room 301', 'classroom', 23.0762800, 72.5126500, 10, TRUE,  TRUE),
('A302',    'Academic Block A - Room 302', 'classroom', 23.0763400, 72.5127200, 10, TRUE,  FALSE),
('B201',    'Academic Block B - Room 201', 'classroom', 23.0764200, 72.5129500, 10, TRUE,  FALSE),
('B202',    'Academic Block B - Room 202', 'classroom', 23.0764800, 72.5130200, 10, TRUE,  FALSE),
('LIB',     'Library',                     'common',    23.0761200, 72.5128500, 25, FALSE, FALSE),
('CANTEEN', 'Canteen',                     'common',    23.0759500, 72.5131500, 30, FALSE, FALSE),
('STAFF',   'Staff Room',                  'office',    23.0762100, 72.5125200, 15, FALSE, FALSE),
('GATE',    'Main Gate',                   'gate',      23.0757800, 72.5124200, 12, FALSE, FALSE),
('PARK',    'Parking',                     'common',    23.0758200, 72.5121000, 35, FALSE, FALSE);

-- =====================================================================
-- SAMPLE DATA — LECTURE SCHEDULE
-- =====================================================================
INSERT INTO lectures (id, start_time, end_time, professor, subject, class_group, zone_code, is_active) VALUES
('L1', '09:00:00', '10:30:00', 'Prof. Akash Bhatt',    'IOT',  'CE-A', 'A301', TRUE),
('L2', '11:00:00', '12:30:00', 'Prof. Madhuri Parekh', 'SE',   'CE-A', 'A301', FALSE),
('L3', '13:00:00', '14:30:00', 'Prof. Shivanee Doshi', 'DBMS', 'CE-A', 'A301', FALSE);

-- =====================================================================
-- SAMPLE DATA — TODAY'S ATTENDANCE (with lecture, time-in, time-out)
-- =====================================================================
INSERT INTO attendance_records
(enrollment, attendee_name, class_group, zone_code, zone_name, latitude, longitude, distance_meters, time_in, time_out, attendance_date, status, verification, lecture_id, subject, professor) VALUES
('210010107001', 'Aarav Patel',    'CE-A', 'A301', 'Academic Block A - Room 301', 23.0762810, 72.5126510, 1.2, CONCAT(CURDATE(),' 09:02:15'), NULL,                              CURDATE(), 'In Lecture', 'Fingerprint', 'L1', 'IOT',  'Prof. Akash Bhatt'),
('210010107002', 'Diya Shah',      'CE-A', 'A301', 'Academic Block A - Room 301', 23.0762790, 72.5126480, 2.1, CONCAT(CURDATE(),' 09:01:42'), NULL,                              CURDATE(), 'In Lecture', 'Face',        'L1', 'IOT',  'Prof. Akash Bhatt'),
('210010107003', 'Vivaan Mehta',   'CE-A', 'A301', 'Academic Block A - Room 301', 23.0762820, 72.5126530, 3.4, CONCAT(CURDATE(),' 09:18:05'), NULL,                              CURDATE(), 'Late',       'Fingerprint', 'L1', 'IOT',  'Prof. Akash Bhatt'),
('210010107004', 'Ananya Desai',   'CE-A', NULL,   '-',                            NULL,        NULL,        NULL, NULL,                          NULL,                              CURDATE(), 'Absent',     'Manual',      'L1', 'IOT',  'Prof. Akash Bhatt'),
('210010107005', 'Arjun Joshi',    'CE-B', 'B201', 'Academic Block B - Room 201', 23.0764210, 72.5129510, 1.8, CONCAT(CURDATE(),' 09:00:32'), CONCAT(CURDATE(),' 10:30:10'),     CURDATE(), 'Present',    'Fingerprint', 'L1', 'IOT',  'Prof. Akash Bhatt'),
('210010107006', 'Saanvi Trivedi', 'CE-B', 'B201', 'Academic Block B - Room 201', 23.0764190, 72.5129490, 2.5, CONCAT(CURDATE(),' 09:00:55'), NULL,                              CURDATE(), 'In Lecture', 'Face',        'L1', 'IOT',  'Prof. Akash Bhatt'),
('210010116001', 'Ishaan Vyas',    'IT',   'A302', 'Academic Block A - Room 302', 23.0763410, 72.5127220, 1.5, CONCAT(CURDATE(),' 09:05:11'), NULL,                              CURDATE(), 'In Lecture', 'Fingerprint', 'L1', 'IOT',  'Prof. Akash Bhatt'),
('210010116002', 'Myra Bhatt',     'IT',   NULL,   '-',                            NULL,        NULL,        NULL, NULL,                          NULL,                              CURDATE(), 'Absent',     'Manual',      'L1', 'IOT',  'Prof. Akash Bhatt');

-- =====================================================================
-- SAMPLE DATA — VISITORS
-- =====================================================================
INSERT INTO visitors (name, phone, purpose, meet_person, id_proof, status, entry_time) VALUES
('Rakesh Sharma', '9825012345', 'Parent Meeting', 'Prof. Akash Bhatt', 'AADHAR-XXXX-1234', 'pending', NULL);

-- =====================================================================
-- SAMPLE DATA — NOTIFICATIONS
-- =====================================================================
INSERT INTO notifications (title, message, audience, notif_type) VALUES
('New visitor request', 'Rakesh Sharma is waiting for approval at the gate.', 'Administration,Security', 'visitor');

-- =====================================================================
-- SAMPLE DATA — GENESIS BLOCK
-- =====================================================================
INSERT INTO blockchain_blocks (block_index, data, previous_hash, hash, nonce, miner) VALUES
(0, 'GENESIS BLOCK - NEXUS-7 Smart Campus Ledger Initialized', '0', '000abc123def456genesisHashNexus7SmartCampusInitial0001', 0, 'system');

-- =====================================================================
-- SAMPLE DATA — ACTIVITY LOGS
-- =====================================================================
INSERT INTO activity_logs (message, log_type, category) VALUES
('NEXUS-7 system initialized', 'success', 'System'),
('Database schema deployed',   'info',    'System'),
('Genesis block mined',        'success', 'Blockchain'),
('Geo-fence zones loaded (9 zones)', 'info', 'GeoFence');

-- =====================================================================
-- USEFUL VIEWS FOR REPORTING
-- =====================================================================
CREATE OR REPLACE VIEW today_attendance AS
SELECT
    a.enrollment,
    a.attendee_name,
    a.class_group,
    a.zone_name,
    TIME(a.time_in)  AS time_in,
    TIME(a.time_out) AS time_out,
    a.status,
    a.verification
FROM attendance_records a
WHERE a.attendance_date = CURDATE()
ORDER BY a.time_in DESC;

CREATE OR REPLACE VIEW class_attendance_summary AS
SELECT
    class_group,
    attendance_date,
    lecture_id,
    COUNT(*)                                                       AS total,
    SUM(CASE WHEN status IN ('Present','In Lecture') THEN 1 ELSE 0 END) AS present_count,
    SUM(CASE WHEN status='Late'    THEN 1 ELSE 0 END)              AS late_count,
    SUM(CASE WHEN status='Absent'  THEN 1 ELSE 0 END)              AS absent_count,
    ROUND(100 * SUM(CASE WHEN status IN ('Present','In Lecture','Late') THEN 1 ELSE 0 END) / COUNT(*), 1) AS attendance_rate_pct
FROM attendance_records
GROUP BY class_group, attendance_date, lecture_id;

-- 7-day attendance trend per class (for Console chart)
CREATE OR REPLACE VIEW weekly_trends AS
SELECT
    class_group,
    attendance_date,
    ROUND(100 * SUM(CASE WHEN status IN ('Present','In Lecture','Late') THEN 1 ELSE 0 END) / COUNT(*), 1) AS rate_pct
FROM attendance_records
WHERE attendance_date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
GROUP BY class_group, attendance_date;

