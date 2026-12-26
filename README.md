# 🎓 Smart Campus & Biometric Attendance System

An automated attendance management solution combining **Biometric Fingerprint Authentication** and **Geo-fencing (10-meter radius check)** to prevent proxy attendance and monitor campus movement in real time.

## 🔄 System Workflow
![System Workflow](Diagram.jpeg)

## ✨ Key Features
* **Biometric Authentication:** Captures student fingerprints via hardware sensor and verifies them against the database.
* **Geo-Fencing Validation:** Checks the student's live location to ensure they are within a **10-meter radius** of the classroom before marking them `PRESENT`.
* **Restricted Area Alerts:** Automatically triggers an `OUT OF BOUNDS` alert if a student scans from a restricted zone (e.g., canteen or outside class).
* **Real-Time Web Dashboard:** Logs attendance status, exact timestamp, and location coordinates into the database with instant dashboard updates.

## ⚙️ How It Works
1. **Fingerprint Scan:** Student arrives at the class/campus and scans their fingerprint.
2. **Identity Verification:** System checks for a database match (`Access Denied` if unrecognized).
3. **Location Check (Geo-fencing):** Verifies if the student is inside the permitted 10-meter classroom zone.
4. **Attendance & Alerts:** Marks attendance as **Present** if inside the zone, or flags an **Out of Bounds** alert if restricted.
5. **Database & Dashboard Sync:** Stores attendance, time, and location data, updating the web dashboard in real time.

## 🛠️ Tech Stack
* **Biometric & Location Integration:** Software-based Fingerprint Verification & Web Geolocation API
* **Frontend:** HTML, CSS, JavaScript (Web Dashboard)
* **Backend & Database:** Node.js (`server.js`), Database
