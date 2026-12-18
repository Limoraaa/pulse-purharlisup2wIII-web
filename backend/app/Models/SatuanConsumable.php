<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SatuanConsumable extends Model
{
    protected $table = 'satuan_consumable';

    protected $fillable = ['nama'];

    /** Cari satuan tanpa membedakan huruf besar/kecil ("pcs" = "Pcs"). */
    public static function cari(string $nama): ?self
    {
        return static::whereRaw('LOWER(nama) = ?', [mb_strtolower(trim($nama))])->first();
    }

    /** Pastikan satuan ada di daftar (dipakai saat consumable disimpan). */
    public static function pastikanAda(?string $nama): void
    {
        $nama = trim(preg_replace('/\s+/', ' ', (string) $nama));
        if ($nama === '' || mb_strlen($nama) > 30 || static::cari($nama)) {
            return;
        }
        static::create(['nama' => $nama]);
    }
}
