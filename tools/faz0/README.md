# Faz 0 · Model kıyas araçları

`docs/v5_devir/04_faz0_model_kiyas_protokolu.md` protokolünün yerel araçları. Ağır çıktılar (`.glb`, `.png`) `output/faz0_benchmark/` altına yazılır ve git'e girmez. Her ücretli çağrı gönderildiği anda `data/faz0_ledger.jsonl` defterine yazılır (o da git'e girmez).

| Komut | Ne yapar | Maliyet |
|---|---|---|
| `npm run faz0:test1` | Test 1 planı ve tahmini maliyet (kuru çalışma) | $0 |
| `npm run faz0:test1 -- --check` | fal uç noktalarını ve girdi alanlarını herkese açık OpenAPI'den doğrular | $0 |
| `npm run faz0:test1 -- --live --budget 15` | 3 nesne × 4 model üretir, Draco-güvenli sırayla işler | ≤ $15 (tahmin $12,90) |
| `npm run faz0:test1 -- --reprocess --yaw tripo_h31=-45` | Ham GLB'leri ölçülen ön yüz açısıyla yeniden kanonikleştirir | $0 |
| `npm run faz0:capture` | V1–V5 çiftleri: dik çevrilmiş gerçek kare + temiz render + kusurlu render | $0 |
| `npm run faz0:gemini` | Gemini isteğini ve en kötü durum maliyetini gösterir (kuru çalışma) | $0 |
| `npm run faz0:gemini -- --live --budget 5` | 2.5 Flash ve 2.5 Pro'yu 5 çiftte yarıştırır | ≤ $5 (tavan ~$0,54) |
| `npm run faz0:capture -- --patches gemini-2.5-pro` | Modelin yamalarını uygulayıp yeniden render eder (kapalı döngü) | $0 |
| `npm run faz0:report && npm run faz0:serve` | Kaan'ın göz onayı sayfası: http://127.0.0.1:5199/ | $0 |

**Anahtarlar:** `FAL_KEY` ortam değişkeni (veya macOS Anahtar Zinciri, servis adı `fal`), `GEMINI_API_KEY` ortam değişkeni. Hiçbir anahtar dosyaya, loga ya da ekrana yazılmaz.

**Notlar**
- `tripo3d/p2` ve `meshy/v7.1` fal'da yok (404). Güncel uç noktalar: `tripo3d/h3.1/image-to-3d` ve `meshy/t2.5/image-to-3d`. Hunyuan `hunyuan-3d/v3.6/image-to-3d`, başında `fal-ai/` olmadan.
- Protokolden tek sapma: D1 (duvar tonu) f038 yerine f189'da, D4 (ölçek) f189 yerine f038'de. f038 karesinde duvar paneli görünmüyor (cam cephe ve ahşap kolon).
- `test2_capture` stüdyoyu `127.0.0.1` üzerinde kendisi başlatır (çalışmıyorsa), karşılaştırma modundaki (`?cam=compare`) gerçek kamera pozunu ve `UPRIGHT_ROT` değerini kullanır.
- Obj-D (gerçek tarama kırpımı) ve çok açılı deneme bu koşuda yok; `scan_20261128T184103Z` R2'ye gelince eklenecek.
