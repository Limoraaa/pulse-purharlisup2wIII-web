<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Consumable;
use App\Models\SatuanConsumable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ConsumableController extends Controller
{
    /**
     * GET /api/consumables
     * Tampilkan semua data consumable, plus stok akhir (computed).
     */
   public function index()
    {
        $consumables = Consumable::active()
            ->withSum('masuk as total_masuk', 'jumlah_masuk')
            ->withSum('keluar as total_keluar', 'jumlah_keluar')
            ->orderBy('kode_barang')
            ->get()
            ->map(function ($item) {
                return [
                    'id' => $item->id,
                    'kode_barang' => $item->kode_barang,
                    'nama' => $item->nama,
                    'merk' => $item->merk,
                    'er_e' => $item->er_e,
                    'type' => $item->type,
                    'ukuran' => $item->ukuran,
                    'satuan' => $item->satuan,
                    'lokasi_penyimpanan' => $item->lokasi_penyimpanan,
                    'stok_tersedia' => $item->stok_tersedia,
                    'stok_akhir' => $item->stok_tersedia,
                    'stok_awal_asli' => $item->stok_awal_asli,
                    'total_masuk' => $item->total_masuk ?? 0,
                    'total_keluar' => $item->total_keluar ?? 0,
                ];
            });

        return response()->json($consumables);
    }
    /**
     * POST /api/consumables
     * Tambah data consumable baru.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'kode_barang' => ['required', 'string', Rule::unique('consumables', 'kode_barang')->where('is_active', true)],
            'nama' => 'required|string',
            'merk' => 'nullable|string',
            'er_e' => 'nullable|string',
            'type' => 'nullable|string',
            'ukuran' => 'nullable|string',
            'satuan' => 'nullable|string',
            'lokasi_penyimpanan' => 'nullable|string|max:150',
            'stok_tersedia' => 'required|integer|min:0',
        ]);

        $validated['stok_awal_asli'] = $validated['stok_tersedia'];

        $consumable = Consumable::create($validated);
        SatuanConsumable::pastikanAda($validated['satuan'] ?? null);

        return response()->json([
            'id' => $consumable->id,
            'kode_barang' => $consumable->kode_barang,
            'nama' => $consumable->nama,
            'merk' => $consumable->merk,
            'er_e' => $consumable->er_e,
            'type' => $consumable->type,
            'ukuran' => $consumable->ukuran,
            'satuan' => $consumable->satuan,
            'lokasi_penyimpanan' => $consumable->lokasi_penyimpanan,
            'stok_tersedia' => $consumable->stok_tersedia,
            'stok_akhir' => $consumable->stok_tersedia,
            'stok_awal_asli' => $consumable->stok_awal_asli,
            'total_masuk' => 0,
            'total_keluar' => 0,
        ], 201);
    }

    /**
     * GET /api/consumables/{id}
     * Tampilkan detail satu consumable, termasuk riwayat masuk & keluar.
     */
    public function show(Consumable $consumable)
    {
        $consumable->load(['masuk', 'keluar.peminta']);

        return response()->json([
            'id' => $consumable->id,
            'kode_barang' => $consumable->kode_barang,
            'nama' => $consumable->nama,
            'merk' => $consumable->merk,
            'er_e' => $consumable->er_e,
            'type' => $consumable->type,
            'ukuran' => $consumable->ukuran,
            'satuan' => $consumable->satuan,
            'lokasi_penyimpanan' => $consumable->lokasi_penyimpanan,
            'stok_tersedia' => $consumable->stok_tersedia,
            'stok_akhir' => $consumable->stok_tersedia,
            'riwayat_masuk' => $consumable->masuk,
            'riwayat_keluar' => $consumable->keluar,
        ]);
    }

    /**
     * PUT/PATCH /api/consumables/{id}
     * Edit data consumable.
     */
    public function update(Request $request, Consumable $consumable)
    {
        $validated = $request->validate([
            'kode_barang' => ['sometimes', 'string', Rule::unique('consumables', 'kode_barang')->where('is_active', true)->ignore($consumable->id)],
            'nama' => 'sometimes|string',
            'merk' => 'nullable|string',
            'er_e' => 'nullable|string',
            'type' => 'nullable|string',
            'ukuran' => 'nullable|string',
            'satuan' => 'nullable|string',
            'lokasi_penyimpanan' => 'nullable|string|max:150',
            'stok_tersedia' => 'sometimes|integer|min:0',
        ]);

        if (array_key_exists('stok_tersedia', $validated)) {
            // Input "Stok Tersedia" dari form merepresentasikan stok_awal_asli
            // (nilai stok awal yang sebenarnya), bukan field live "stok_tersedia".
            // stok_tersedia (live) dihitung ulang: stok_awal_asli + masuk - keluar.
            $totalMasuk = $consumable->masuk()->sum('jumlah_masuk');
            $totalKeluar = $consumable->keluar()->sum('jumlah_keluar');

            $validated['stok_awal_asli'] = $validated['stok_tersedia'];
            $validated['stok_tersedia'] = $validated['stok_awal_asli'] + $totalMasuk - $totalKeluar;

            if ($validated['stok_tersedia'] < 0) {
                return response()->json([
                    'message' => "Stok awal terlalu kecil: barang yang sudah keluar ({$totalKeluar}) melebihi stok awal + barang masuk.",
                    'errors' => ['stok_tersedia' => ['Stok awal terlalu kecil dibanding riwayat barang keluar.']],
                ], 422);
            }
        }

        $consumable->update($validated);
        if (array_key_exists('satuan', $validated)) {
            SatuanConsumable::pastikanAda($validated['satuan']);
        }
        $consumable->loadSum('masuk as total_masuk', 'jumlah_masuk');
        $consumable->loadSum('keluar as total_keluar', 'jumlah_keluar');

        return response()->json([
            'id' => $consumable->id,
            'kode_barang' => $consumable->kode_barang,
            'nama' => $consumable->nama,
            'merk' => $consumable->merk,
            'er_e' => $consumable->er_e,
            'type' => $consumable->type,
            'ukuran' => $consumable->ukuran,
            'satuan' => $consumable->satuan,
            'lokasi_penyimpanan' => $consumable->lokasi_penyimpanan,
            'stok_tersedia' => $consumable->stok_tersedia,
            'stok_akhir' => $consumable->stok_tersedia,
            'stok_awal_asli' => $consumable->stok_awal_asli,
            'total_masuk' => $consumable->total_masuk ?? 0,
            'total_keluar' => $consumable->total_keluar ?? 0,
        ]);
    }
    /**
     * DELETE /api/consumables/{id}
     * Hapus data consumable.
     */
    public function destroy(Consumable $consumable)
    {
        $consumable->update(['is_active' => false]);

        return response()->json(['message' => 'Data consumable berhasil dihapus']);
    }
}
