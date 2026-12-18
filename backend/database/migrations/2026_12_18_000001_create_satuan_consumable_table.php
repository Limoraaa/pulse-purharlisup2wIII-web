<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Daftar pilihan satuan di form Data Consumable (bisa ditambah & dihapus pengguna).
// Diisi awal dengan satuan bawaan + semua satuan yang sudah dipakai data consumable.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('satuan_consumable', function (Blueprint $table) {
            $table->id();
            $table->string('nama', 30)->unique();
            $table->timestamps();
        });

        $sudah = [];
        $isi = array_merge(['Pcs', 'Kg', 'Meter'], DB::table('consumables')->whereNotNull('satuan')->pluck('satuan')->all());
        foreach ($isi as $nama) {
            $nama = mb_substr(trim(preg_replace('/\s+/', ' ', (string) $nama)), 0, 30);
            $kunci = mb_strtolower($nama);
            if ($nama === '' || isset($sudah[$kunci])) {
                continue;
            }
            $sudah[$kunci] = true;
            DB::table('satuan_consumable')->insert(['nama' => $nama, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('satuan_consumable');
    }
};
