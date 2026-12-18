<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// --- Controller Imports ---
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ConsumableController;
use App\Http\Controllers\Api\SatuanConsumableController;
use App\Http\Controllers\Api\ToolController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\PemintaController;
use App\Http\Controllers\Api\PeminjamanController;
use App\Http\Controllers\Api\ConsumableMasukController;
use App\Http\Controllers\Api\ConsumableKeluarController;
use App\Http\Controllers\Api\ToolMasukController;
use App\Http\Controllers\Api\LaporanKerusakanController;
use App\Http\Controllers\Api\OrderConsumableController;
use App\Http\Controllers\Api\OrderToolController;
use App\Http\Controllers\Api\PekerjaanController;
use App\Http\Controllers\Api\RolePermissionController;
use App\Http\Controllers\Api\MesinProduksiController;
use App\Http\Controllers\Api\LogPemeliharaanMesinController;
use App\Http\Controllers\Api\LogAktivitasMesinController;
use App\Http\Controllers\Api\MotorKonversiController;
use App\Http\Controllers\Api\LogPemeliharaanMotorKonversiController;
use App\Http\Controllers\Api\RencanaPemeliharaanMesinController;
use App\Http\Controllers\Api\KalibrasiMesinController;
use App\Http\Controllers\Api\MappingPengerjaanMesinController;
use App\Http\Controllers\Api\LaporanAnggaranController;
use App\Http\Controllers\Api\DokumenMesinController;
use App\Http\Controllers\Api\KebutuhanMesinController;
use App\Http\Controllers\Api\OliController; // <-- IMPORT BARU UNTUK OLI

// ==========================================
// 1. ROUTE PUBLIK (Tanpa Auth)
// ==========================================
Route::post('/login', [AuthController::class, 'login']);

// ==========================================
// 2. ROUTE TERLINDUNG (WAJIB LOGIN & CEK HAK AKSES)
// ==========================================
Route::middleware('auth:sanctum')->group(function () {

    // ------------------------------------------
    // A. GENERAL (Bisa diakses siapapun yang login)
    // ------------------------------------------
    Route::post('/logout', [AuthController::class, 'logout']);

    Route::get('/user', function (Request $request) {
        $user = $request->user()->load('roles', 'permissions');
        $user->all_permissions = $user->getAllPermissions()->pluck('name');
        return $user;
    });

    Route::get('/profile', [UserController::class, 'profile']);
    Route::put('/profile', [UserController::class, 'updateProfile']);
    Route::patch('/profile', [UserController::class, 'updateProfile']);
    Route::post('/profile/photo', [UserController::class, 'uploadPhoto']);
    Route::patch('/profile/password', [UserController::class, 'changePassword']);


    // ==========================================
    // DOMAIN: OPERASIONAL ALAT
    // ==========================================

    // ------------------------------------------
    // B. MODUL DASHBOARD (switch: view_dashboard)
    // ------------------------------------------
    Route::middleware('permission:view_dashboard')->prefix('dashboard')->group(function () {
        Route::get('/summary', [DashboardController::class, 'summary']);
        Route::get('/stok-menipis', [DashboardController::class, 'stokMenipis']);
        Route::get('/telat-kembali', [DashboardController::class, 'telatKembali']);
        Route::get('/alat-terpopuler', [DashboardController::class, 'alatTerpopuler']);
        Route::get('/consumable-terpopuler', [DashboardController::class, 'consumableTerpopuler']);
        Route::get('/kerusakan-summary', [DashboardController::class, 'kerusakanSummary']);
        Route::get('/aktivitas-terbaru', [DashboardController::class, 'aktivitasTerbaru']);
        Route::get('/tren-peminjaman', [DashboardController::class, 'trenPeminjaman']);
        Route::get('/tren-consumable', [DashboardController::class, 'trenConsumable']);
    });


    // ------------------------------------------
    // C. MODUL INVENTARIS
    // ------------------------------------------
    Route::middleware('permission:view_inventaris')->group(function () {
        Route::get('/pekerjaan/active', [PekerjaanController::class, 'getActive']);
        Route::apiResource('pekerjaan', PekerjaanController::class)->only(['index']);
    });

    Route::middleware('permission:view_inventaris|view_transaksi')->group(function () {
        Route::apiResource('tools-masuk', ToolMasukController::class)->only(['index', 'show']);
        Route::apiResource('consumable-masuk', ConsumableMasukController::class)->only(['index', 'show']);
    });

    Route::middleware('permission:view_inventaris|view_transaksi|view_riwayat|view_order')->group(function () {
        Route::apiResource('tools', ToolController::class)->only(['index', 'show']);
        Route::apiResource('consumable', ConsumableController::class)->only(['index', 'show']);
        Route::get('/satuan-consumable', [SatuanConsumableController::class, 'index']);
        Route::apiResource('peminta', PemintaController::class)->only(['index', 'show']);
    });

    // Data Oli: dibaca oleh pemegang izin Data Oli, juga oleh form Data Mesin (oli standar)
    // dan form Catatan Pemeliharaan (pilih oli yang dipakai)
    Route::middleware('permission:view_data_oli|manage_data_oli|view_data_mesin|view_pemeliharaan_mesin|process_pemeliharaan_mesin')->group(function () {
        Route::apiResource('olis', OliController::class)->only(['index', 'show']);
        Route::get('/olis/{id}/riwayat', [OliController::class, 'riwayat']);
    });

    // process_* = level "Isi catatan" (pekerja/vendor): butuh daftar mesin untuk halaman catatan
    Route::middleware('permission:view_inventaris|view_pemeliharaan_mesin|view_operasional_mesin|view_data_mesin|process_operasional_mesin|process_pemeliharaan_mesin')->group(function () {
        Route::apiResource('mesin-produksi', MesinProduksiController::class)->only(['index', 'show']);
    });

    Route::middleware('permission:view_inventaris|view_pemeliharaan_motor_konversi')->group(function () {
        Route::apiResource('motor-konversi', MotorKonversiController::class)->only(['index', 'show']);
    });

    Route::middleware('permission:manage_inventaris')->group(function () {
        Route::apiResource('tools', ToolController::class)->except(['index', 'show']);
        Route::patch('/tools/{tool}/kurangi-stok', [ToolController::class, 'kurangiStok']);
        Route::apiResource('consumable', ConsumableController::class)->except(['index', 'show']);
        Route::post('/satuan-consumable', [SatuanConsumableController::class, 'store']);
        Route::delete('/satuan-consumable/{id}', [SatuanConsumableController::class, 'destroy']);
    });

    // Kelola Data Oli (tambah, ubah stok, hapus): level "Akses penuh" Data Oli di matriks
    Route::middleware('permission:manage_data_oli')->group(function () {
        Route::apiResource('olis', OliController::class)->except(['index', 'show']);
    });

    Route::middleware('permission:manage_transaksi')->group(function () {
        Route::apiResource('tools-masuk', ToolMasukController::class)->except(['index', 'show']);
        Route::apiResource('consumable-masuk', ConsumableMasukController::class)->except(['index', 'show']);
    });

    // Master data mesin dikelola dari halaman Data Mesin
    Route::middleware('permission:manage_data_mesin')->group(function () {
        Route::patch('/mesin-produksi/{id}/toggle-status', [MesinProduksiController::class, 'toggleStatus']);
        Route::apiResource('mesin-produksi', MesinProduksiController::class)->except(['index', 'show']);
    });

    Route::middleware('permission:manage_pemeliharaan_motor_konversi')->group(function () {
        Route::patch('/motor-konversi/{id}/toggle-status', [MotorKonversiController::class, 'toggleStatus']);
        Route::apiResource('motor-konversi', MotorKonversiController::class)->except(['index', 'show']);
    });

    Route::middleware('permission:manage_master_data')->group(function () {
        Route::apiResource('peminta', PemintaController::class)->except(['index', 'show']);
        Route::patch('/peminta/{id}/aktifkan', [PemintaController::class, 'aktifkan']);
        Route::apiResource('pekerjaan', PekerjaanController::class)->except(['index', 'show']);
        Route::patch('/pekerjaan/{id}/toggle-status', [PekerjaanController::class, 'toggleStatus']);
    });


    // ------------------------------------------
    // D. MODUL TRANSAKSI & RIWAYAT
    // ------------------------------------------
    // Keranjang (scan barcode dari halaman Data Tools / Data Consumable).
    // Didaftarkan sebelum apiResource agar /antrean tidak dianggap sebagai {id}.
    Route::middleware('permission:view_inventaris|view_transaksi|process_transaksi')->group(function () {
        Route::get('/peminjaman/antrean', [PeminjamanController::class, 'antrean']);
        Route::get('/consumable-keluar/antrean', [ConsumableKeluarController::class, 'antrean']);
    });

    Route::middleware('permission:process_transaksi')->group(function () {
        Route::post('/peminjaman/scan', [PeminjamanController::class, 'scan']);
        Route::patch('/peminjaman/cart/{id}', [PeminjamanController::class, 'updateCartItem']);
        Route::delete('/peminjaman/cart/{id}', [PeminjamanController::class, 'removeCartItem']);

        Route::post('/consumable-keluar/scan', [ConsumableKeluarController::class, 'scan']);
        Route::patch('/consumable-keluar/cart/{id}', [ConsumableKeluarController::class, 'updateCartItem']);
        Route::delete('/consumable-keluar/antrean/{consumable_id}', [ConsumableKeluarController::class, 'hapusAntrean']);
        Route::post('/consumable-keluar/proses', [ConsumableKeluarController::class, 'prosesCartConsumable']);
    });

    Route::middleware('permission:view_riwayat')->group(function () {
        Route::get('/peminjaman/belum-kembali', [PeminjamanController::class, 'belumKembali']);
    });

    Route::middleware('permission:view_transaksi|view_riwayat')->group(function () {
        Route::apiResource('peminjaman', PeminjamanController::class)->only(['index', 'show']);
        Route::apiResource('consumable-keluar', ConsumableKeluarController::class)->only(['index', 'show']);
    });

    Route::middleware('permission:process_transaksi')->group(function () {
        Route::post('/peminjaman/proses', [PeminjamanController::class, 'prosesPeminjaman']);
        Route::patch('/peminjaman/{id}/kembali', [PeminjamanController::class, 'kembali']);
    });

    Route::middleware('permission:manage_transaksi')->group(function () {
        Route::apiResource('peminjaman', PeminjamanController::class)->except(['index', 'show', 'store']);
        Route::apiResource('consumable-keluar', ConsumableKeluarController::class)->except(['index', 'show', 'store']);
    });


    // ------------------------------------------
    // E. MODUL PENGAJUAN ORDER
    // ------------------------------------------
    Route::middleware('permission:view_order')->group(function () {
        Route::get('/order-consumable', [OrderConsumableController::class, 'index']);
        Route::get('/order-tools', [OrderToolController::class, 'index']);
    });

    Route::middleware('permission:create_order')->group(function () {
        Route::post('/order-consumable', [OrderConsumableController::class, 'store']);
        Route::post('/order-tools', [OrderToolController::class, 'store']);
    });

    Route::middleware('permission:process_order|manage_order')->group(function () {
        Route::put('/order-consumable/{id}/status', [OrderConsumableController::class, 'updateStatus']);
        Route::put('/order-consumable/{id}', [OrderConsumableController::class, 'update']);
        Route::delete('/order-consumable/{id}', [OrderConsumableController::class, 'destroy']);
        Route::put('/order-tools/{id}/status', [OrderToolController::class, 'updateStatus']);
        Route::put('/order-tools/{id}', [OrderToolController::class, 'update']);
        Route::delete('/order-tools/{id}', [OrderToolController::class, 'destroy']);
    });


    // ------------------------------------------
    // F. MODUL LAPORAN KERUSAKAN ALAT
    // ------------------------------------------
    Route::middleware('permission:view_kerusakan_alat|view_riwayat')->group(function () {
        Route::apiResource('laporan-kerusakan', LaporanKerusakanController::class)->only(['index', 'show']);
    });

    Route::middleware('permission:create_kerusakan_alat')->group(function () {
        Route::post('/laporan-kerusakan', [LaporanKerusakanController::class, 'store']);
    });

    Route::middleware('permission:process_kerusakan_alat')->group(function () {
        Route::patch('/laporan-kerusakan/{id}/repair', [LaporanKerusakanController::class, 'repair']);
        Route::patch('/laporan-kerusakan/{id}/tandai-permanen', [LaporanKerusakanController::class, 'tandaiPermanen']);
    });

    Route::middleware('permission:manage_kerusakan_alat')->group(function () {
        Route::apiResource('laporan-kerusakan', LaporanKerusakanController::class)->except(['index', 'show', 'store']);
    });


    // ==========================================
    // LAPORAN ANGGARAN (berdiri sendiri)
    // ==========================================
    // Ikut hak akses Pemeliharaan Mesin: "Lihat saja" = view, "Kelola penuh" = manage
    Route::middleware('permission:view_pemeliharaan_mesin')->group(function () {
        Route::get('/laporan-anggaran', [LaporanAnggaranController::class, 'index']);
    });

    Route::middleware('permission:manage_pemeliharaan_mesin')->group(function () {
        Route::post('/laporan-anggaran/disburse', [LaporanAnggaranController::class, 'storeDisburse']);
        Route::put('/laporan-anggaran/disburse/{id}', [LaporanAnggaranController::class, 'updateDisburse']);
        Route::delete('/laporan-anggaran/disburse/{id}', [LaporanAnggaranController::class, 'destroyDisburse']);

        Route::post('/laporan-anggaran/pekerjaan', [LaporanAnggaranController::class, 'storePekerjaan']);
        Route::put('/laporan-anggaran/pekerjaan/{id}', [LaporanAnggaranController::class, 'updatePekerjaan']);
        Route::delete('/laporan-anggaran/pekerjaan/{id}', [LaporanAnggaranController::class, 'destroyPekerjaan']);
    });

    // ==========================================
    // DOMAIN: PEMELIHARAAN MESIN
    // ==========================================
    Route::middleware('permission:view_dashboard_pemeliharaan')->group(function () {
        Route::get('/pemeliharaan/dashboard-stats', [LogPemeliharaanMesinController::class, 'getDashboardStats']);
    });

    // Level "Isi catatan" (process_pemeliharaan_mesin) ikut bisa membaca catatan pemeliharaan
    Route::middleware('permission:view_pemeliharaan_mesin|process_pemeliharaan_mesin')->group(function () {
        Route::get('/log-pemeliharaan', [LogPemeliharaanMesinController::class, 'index']);

        // Pindahkan rute spesifik "mesin/{mesin_id}" ke atas SEBELUM rute dinamis "{id}"
        Route::get('/log-pemeliharaan/mesin/{mesin_id}', [LogPemeliharaanMesinController::class, 'getByMesin']);

    });

    // Tambah catatan: "Isi catatan" & "Kelola penuh"; ubah/hapus hanya "Kelola penuh"
    Route::middleware('permission:process_pemeliharaan_mesin|manage_pemeliharaan_mesin')->group(function () {
        Route::post('/log-pemeliharaan', [LogPemeliharaanMesinController::class, 'store']);
    });

    Route::middleware('permission:manage_pemeliharaan_mesin')->group(function () {
        Route::put('/log-pemeliharaan/{id}', [LogPemeliharaanMesinController::class, 'update']);
        Route::delete('/log-pemeliharaan/{id}', [LogPemeliharaanMesinController::class, 'destroy']);
    });

    // ------------------------------------------
    // OPERASIONAL MESIN (Catatan Aktivitas & Plotting Jadwal)
    // "Lihat saja" = view_operasional_mesin, "Isi catatan" = process_operasional_mesin
    // (hanya Catatan Aktivitas, tambah saja), "Kelola penuh" = manage_operasional_mesin
    // ------------------------------------------
    Route::middleware('permission:view_operasional_mesin|process_operasional_mesin')->group(function () {
        Route::get('/log-aktivitas', [LogAktivitasMesinController::class, 'index']);
        // Rute spesifik "mesin/{mesin_id}" harus di atas rute dinamis "{id}"
        Route::get('/log-aktivitas/mesin/{mesin_id}', [LogAktivitasMesinController::class, 'getByMesin']);
    });

    Route::middleware('permission:view_operasional_mesin|manage_plotting_operasional')->group(function () {
        Route::get('/mapping-pengerjaan', [MappingPengerjaanMesinController::class, 'index']);
    });

    Route::middleware('permission:process_operasional_mesin|manage_operasional_mesin')->group(function () {
        Route::post('/log-aktivitas', [LogAktivitasMesinController::class, 'store']);
    });

    Route::middleware('permission:manage_operasional_mesin')->group(function () {
        Route::put('/log-aktivitas/{id}', [LogAktivitasMesinController::class, 'update']);
        Route::delete('/log-aktivitas/{id}', [LogAktivitasMesinController::class, 'destroy']);
    });

    // Plotting Jadwal Operasional: pengelola Operasional atau izin khusus (mis. PIC Mesin)
    Route::middleware('permission:manage_operasional_mesin|manage_plotting_operasional')->group(function () {
        Route::post('/mapping-pengerjaan', [MappingPengerjaanMesinController::class, 'store']);
        Route::put('/mapping-pengerjaan/{id}', [MappingPengerjaanMesinController::class, 'update']);
        Route::delete('/mapping-pengerjaan/{id}', [MappingPengerjaanMesinController::class, 'destroy']);
    });

    // ------------------------------------------
    // DOKUMEN MESIN (IK Operasional, IK Pemeliharaan, HIRARC)
    // Hak akses detail per jenis dokumen dicek di DokumenMesinController
    // ------------------------------------------
    Route::middleware('permission:view_operasional_mesin|view_pemeliharaan_mesin|process_operasional_mesin|process_pemeliharaan_mesin')->group(function () {
        Route::get('/dokumen-mesin', [DokumenMesinController::class, 'show']);
        Route::get('/dokumen-mesin/{id}/file', [DokumenMesinController::class, 'file']);
        Route::post('/dokumen-mesin', [DokumenMesinController::class, 'store']);
        Route::delete('/dokumen-mesin/{id}', [DokumenMesinController::class, 'destroy']);
    });

    // ------------------------------------------
    // KEBUTUHAN ALAT & CONSUMABLE PEMELIHARAAN MESIN (catatan, tidak terhubung ke gudang)
    // ------------------------------------------
    Route::middleware('permission:view_pemeliharaan_mesin|process_pemeliharaan_mesin')->group(function () {
        Route::get('/kebutuhan-mesin', [KebutuhanMesinController::class, 'index']);
    });

    // Kelola kebutuhan: pengelola Pemeliharaan atau izin khusus (mis. PIC Mesin)
    Route::middleware('permission:manage_pemeliharaan_mesin|manage_kebutuhan_mesin')->group(function () {
        Route::post('/kebutuhan-mesin', [KebutuhanMesinController::class, 'store']);
        Route::put('/kebutuhan-mesin/{id}', [KebutuhanMesinController::class, 'update']);
        Route::delete('/kebutuhan-mesin/{id}', [KebutuhanMesinController::class, 'destroy']);
    });

    // ------------------------------------------
    // KALIBRASI MESIN
    // ------------------------------------------
    Route::middleware('permission:view_pemeliharaan_mesin')->group(function () {
        Route::get('/pemeliharaan/kalibrasi', [KalibrasiMesinController::class, 'index']);
    });

    // Tab Kalibrasi di halaman detail mesin juga terbaca oleh level "Isi catatan"
    Route::middleware('permission:view_pemeliharaan_mesin|process_pemeliharaan_mesin')->group(function () {
        Route::get('/pemeliharaan/kalibrasi/mesin/{mesin_id}', [KalibrasiMesinController::class, 'getByMesin']);
    });
 
    Route::middleware('permission:manage_pemeliharaan_mesin')->group(function () {
        Route::post('/pemeliharaan/kalibrasi', [KalibrasiMesinController::class, 'store']);
        Route::put('/pemeliharaan/kalibrasi/{id}', [KalibrasiMesinController::class, 'update']);
        Route::delete('/pemeliharaan/kalibrasi/{id}', [KalibrasiMesinController::class, 'destroy']);
    });

    
    // ------------------------------------------
    // RENCANA PEMELIHARAAN MESIN (jadwal mingguan per tahun)
    // ------------------------------------------
    // Level "Isi catatan" butuh daftar rencana per mesin untuk tombol "Kerjakan" di halaman catatan
    Route::middleware('permission:view_pemeliharaan_mesin|process_pemeliharaan_mesin|manage_rencana_pemeliharaan')->group(function () {
        Route::get('/rencana-pemeliharaan', [RencanaPemeliharaanMesinController::class, 'index']);
    });
 
    Route::middleware('permission:manage_pemeliharaan_mesin|manage_rencana_pemeliharaan')->group(function () {
        Route::post('/rencana-pemeliharaan', [RencanaPemeliharaanMesinController::class, 'store']);
        Route::put('/rencana-pemeliharaan/{id}', [RencanaPemeliharaanMesinController::class, 'update']);
        Route::delete('/rencana-pemeliharaan/{id}', [RencanaPemeliharaanMesinController::class, 'destroy']);
    });

    
    

    // ==========================================
    // DOMAIN: PEMELIHARAAN MOTOR KONVERSI
    // ==========================================
    Route::middleware('permission:view_dashboard_pemeliharaan_motor_konversi')->group(function () {
        Route::get('/pemeliharaan-motor-konversi/dashboard-stats', [LogPemeliharaanMotorKonversiController::class, 'getDashboardStats']);
    });

    Route::middleware('permission:view_pemeliharaan_motor_konversi')->group(function () {
        Route::get('/log-pemeliharaan-motor', [LogPemeliharaanMotorKonversiController::class, 'index']);

        // PINDAHKAN INI KE ATAS (Sebelum {id})
        // Pastikan posisinya tetap di ATAS rute /{id}
        Route::get('/log-pemeliharaan-motor/by-motor/{motor_id}', [LogPemeliharaanMotorKonversiController::class, 'getByMotor']);

        Route::get('/log-pemeliharaan-motor/{id}', [LogPemeliharaanMotorKonversiController::class, 'show']);
    });

    Route::middleware('permission:process_pemeliharaan_motor_konversi')->group(function () {
        Route::post('/log-pemeliharaan-motor', [LogPemeliharaanMotorKonversiController::class, 'store']);
        Route::put('/log-pemeliharaan-motor/{id}', [LogPemeliharaanMotorKonversiController::class, 'update']);
        Route::delete('/log-pemeliharaan-motor/{id}', [LogPemeliharaanMotorKonversiController::class, 'destroy']);
    });


    // ==========================================
    // DOMAIN: ADMINISTRASI
    // ==========================================
    Route::middleware('permission:view_users|manage_users')->group(function () {
        Route::get('/roles', [RolePermissionController::class, 'index']);
    });

    Route::middleware('permission:view_users')->group(function () {
        Route::apiResource('users', UserController::class)->only(['index', 'show']);
    });

    Route::middleware('permission:manage_users')->group(function () {
        Route::apiResource('users', UserController::class)->except(['index', 'show']);
        Route::patch('/users/{id}/reset-password', [UserController::class, 'resetPassword']);
        Route::patch('/users/{id}/aktifkan', [UserController::class, 'activate']);
    });

    Route::middleware('role:Super Admin')->group(function () {
        Route::get('/permissions/matrix', [RolePermissionController::class, 'getMatrix']);
        Route::put('/permissions/matrix', [RolePermissionController::class, 'updateMatrix']);
        Route::post('/roles', [RolePermissionController::class, 'store']);
        Route::patch('/roles/{id}/color', [RolePermissionController::class, 'updateColor']);
        Route::patch('/roles/{id}/name', [RolePermissionController::class, 'updateName']);
        Route::delete('/roles/{id}', [RolePermissionController::class, 'destroy']);
        Route::get('/roles/{id}/permissions', [RolePermissionController::class, 'getRolePermissions']);
        Route::put('/roles/{id}/permissions', [RolePermissionController::class, 'updateRolePermissions']);
    });

   Route::middleware('permission:view_inventaris|view_pemeliharaan_mesin|process_pemeliharaan_mesin')->group(function () {
    Route::get('/mesin-produksi/{id}/part-mapping', [MesinProduksiController::class, 'getPartMapping']);
    });

    Route::middleware('permission:manage_pemeliharaan_mesin|manage_peta_part')->group(function () {
    Route::put('/mesin-produksi/{id}/part-mapping', [MesinProduksiController::class, 'savePartMapping']);
    Route::post('/mesin-produksi/{id}/upload-gambar', [MesinProduksiController::class, 'uploadGambar']);
    });

    // ==========================================
    // ROUTE PART MAPPING MOTOR KONVERSI
    // ==========================================
    Route::middleware('permission:view_inventaris|view_pemeliharaan_motor_konversi')->group(function () {
        Route::get('/motor-konversi/{id}/part-mapping', [MotorKonversiController::class, 'getPartMapping']);
    });

    Route::middleware('permission:manage_pemeliharaan_motor_konversi')->group(function () {
        Route::put('/motor-konversi/{id}/part-mapping', [MotorKonversiController::class, 'savePartMapping']);
        Route::post('/motor-konversi/{id}/upload-gambar', [MotorKonversiController::class, 'uploadGambar']);
    });

});