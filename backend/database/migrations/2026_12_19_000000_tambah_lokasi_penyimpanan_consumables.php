<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Kolom baru, boleh kosong: data consumable yang sudah ada tidak berubah (tampil "-" sampai diisi lewat Edit)
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('consumables', 'lokasi_penyimpanan')) {
            Schema::table('consumables', function (Blueprint $table) {
                $table->string('lokasi_penyimpanan', 150)->nullable()->after('satuan');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('consumables', 'lokasi_penyimpanan')) {
            Schema::table('consumables', function (Blueprint $table) {
                $table->dropColumn('lokasi_penyimpanan');
            });
        }
    }
};
