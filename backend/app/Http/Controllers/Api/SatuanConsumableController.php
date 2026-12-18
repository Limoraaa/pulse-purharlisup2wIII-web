<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Consumable;
use App\Models\SatuanConsumable;
use Illuminate\Http\Request;

class SatuanConsumableController extends Controller
{
    /** GET /api/satuan-consumable */
    public function index()
    {
        return response()->json(SatuanConsumable::orderBy('nama')->get(['id', 'nama']));
    }

    /** POST /api/satuan-consumable — satuan yang sudah ada (beda huruf besar/kecil) tidak dibuat dobel */
    public function store(Request $request)
    {
        $data = $request->validate(['nama' => 'required|string|max:30']);
        $nama = trim(preg_replace('/\s+/', ' ', $data['nama']));

        if ($ada = SatuanConsumable::cari($nama)) {
            return response()->json($ada->only(['id', 'nama']));
        }

        $satuan = SatuanConsumable::create(['nama' => $nama]);

        return response()->json($satuan->only(['id', 'nama']), 201);
    }

    /** DELETE /api/satuan-consumable/{id} — ditolak bila masih dipakai data consumable */
    public function destroy($id)
    {
        $satuan = SatuanConsumable::findOrFail($id);

        $dipakai = Consumable::where('is_active', true)
            ->whereRaw('LOWER(satuan) = ?', [mb_strtolower($satuan->nama)])
            ->count();

        if ($dipakai > 0) {
            return response()->json([
                'message' => "Satuan \"{$satuan->nama}\" masih dipakai oleh {$dipakai} data consumable, jadi tidak bisa dihapus. Ganti dulu satuan pada data tersebut.",
            ], 422);
        }

        $satuan->delete();

        return response()->json(['message' => "Satuan \"{$satuan->nama}\" dihapus."]);
    }
}
