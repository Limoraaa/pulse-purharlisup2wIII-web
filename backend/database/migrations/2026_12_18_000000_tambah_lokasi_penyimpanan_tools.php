<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Kolom baru, boleh kosong: data tools yang sudah ada tidak berubah (tampil "-" sampai diisi lewat Edit)
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('tools', 'lokasi_penyimpanan')) {
            Schema::table('tools', function (Blueprint $table) {
                $table->string('lokasi_penyimpanan', 150)->nullable()->after('ukuran');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('tools', 'lokasi_penyimpanan')) {
            Schema::table('tools', function (Blueprint $table) {
                $table->dropColumn('lokasi_penyimpanan');
            });
        }
    }
};
