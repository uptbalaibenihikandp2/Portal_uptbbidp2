const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mysql = require('mysql2/promise');

const app = express();

// Port dinamis untuk Render (Render menyediakan PORT via environment variable)
const PORT = process.env.PORT || 3000;

// 1. Konfigurasi Database MySQL (Membaca Env Variable Cloud / Fallback ke Lokal)
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'db_bbi_makassar',
    port: process.env.DB_PORT ? parseInt(process.env.DB_PORT) : 3306,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
};

// Middleware Connections Pool
const pool = mysql.createPool(dbConfig);

// Test Koneksi MySQL saat server start
async function testDbConnection() {
    try {
        const connection = await pool.getConnection();
        console.log(`✅ Terhubung ke database MySQL: ${dbConfig.database} pada host ${dbConfig.host}`);
        connection.release();
    } catch (error) {
        console.error('❌ Gagal terhubung ke database MySQL:', error.message);
    }
}
testDbConnection();

// 2. Middleware Express & CORS
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve file statis HTML/CSS/JS (jika file index.html & admin.html ditaruh di folder proyek yang sama)
app.use(express.static(path.join(__dirname, 'public'))); 
// Jika file index.html ada di root folder, gunakan: app.use(express.static(__dirname));

// Folder upload berkas
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}
app.use('/uploads', express.static(uploadDir));

// 3. Konfigurasi Multer Upload File
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// ==========================================
// API ROUTES
// ==========================================

// GET: Health Check API Status
app.get('/api', (req, res) => {
    res.json({ success: true, message: 'API SIPP BBI Berjalan Aktif!' });
});

// POST: Simpan permohonan baru
app.post('/api/permohonan', upload.fields([
    { name: 'berkas_ktp', maxCount: 1 },
    { name: 'berkas_proposal', maxCount: 1 }
]), async (req, res) => {
    try {
        const { kategori, nama, nik, whatsapp, jenis_bibit, jumlah_bibit, alamat_kolam, koordinat } = req.body;

        const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const randomNum = Math.floor(100 + Math.random() * 900);
        const no_tiket = `BBI-${today}-${randomNum}`;

        const fileKtp = req.files && req.files['berkas_ktp'] ? req.files['berkas_ktp'][0].filename : null;
        const fileProposal = req.files && req.files['berkas_proposal'] ? req.files['berkas_proposal'][0].filename : null;

        const query = `
            INSERT INTO permohonan 
            (no_tiket, kategori, nama, nik, whatsapp, jenis_bibit, jumlah_bibit, alamat_kolam, koordinat, berkas_ktp, berkas_proposal) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const [result] = await pool.execute(query, [
            no_tiket, kategori, nama, nik, whatsapp, jenis_bibit, jumlah_bibit, alamat_kolam, koordinat || null, fileKtp, fileProposal
        ]);

        console.log(`[DB INSERT] Permohonan Baru Diberikan Tiket: ${no_tiket} (ID: ${result.insertId})`);

        res.status(201).json({
            success: true,
            message: 'Permohonan berhasil disimpan di database',
            no_tiket: no_tiket,
            id: result.insertId
        });
    } catch (error) {
        console.error('Error insert database:', error);
        res.status(500).json({ success: false, message: 'Gagal menyimpan permohonan ke database' });
    }
});

// GET: Ambil seluruh data permohonan
app.get('/api/permohonan', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM permohonan ORDER BY id DESC');
        res.json({
            success: true,
            count: rows.length,
            data: rows
        });
    } catch (error) {
        console.error('Error fetch data:', error);
        res.status(500).json({ success: false, message: 'Gagal mengambil data dari database' });
    }
});

// GET: Track permohonan berdasarkan No Tiket
app.get('/api/permohonan/track/:noTiket', async (req, res) => {
    try {
        const { noTiket } = req.params;
        const [rows] = await pool.execute('SELECT * FROM permohonan WHERE UPPER(no_tiket) = UPPER(?)', [noTiket]);

        if (rows.length > 0) {
            res.json({ success: true, data: rows[0] });
        } else {
            res.status(404).json({ success: false, message: 'Nomor tiket tidak ditemukan' });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: 'Gagal melacak nomor tiket' });
    }
});

// PUT: Update status permohonan dari admin
app.put('/api/permohonan/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const [result] = await pool.execute('UPDATE permohonan SET status = ? WHERE id = ?', [status, id]);

        if (result.affectedRows > 0) {
            console.log(`[DB UPDATE] Status ID ${id} diubah menjadi ${status}`);
            res.json({ success: true, message: `Status berhasil diubah menjadi ${status}` });
        } else {
            res.status(404).json({ success: false, message: 'Data permohonan tidak ditemukan' });
        }
    } catch (error) {
        console.error('Error update status:', error);
        res.status(500).json({ success: false, message: 'Gagal memperbarui status' });
    }
});

// 4. Jalankan Server
app.listen(PORT, () => {
    console.log(`===================================================`);
    console.log(`Server SIPP BBI berjalan aktif pada port: ${PORT}`);
    console.log(`===================================================`);
});