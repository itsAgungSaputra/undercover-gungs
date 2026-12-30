import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config({ override: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());
app.use('/assets', express.static(path.join(__dirname, 'assets')));

function getAiClient(): GoogleGenAI | null {
  dotenv.config({ override: true });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeWordKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
}

function resolveDifficulty(raw: unknown): 'EASY' | 'NORMAL' | 'HARD' {
  const val = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (val === 'EASY' || val === 'HARD') return val;
  return 'NORMAL';
}

function getDifficultyGuide(difficulty: 'EASY' | 'NORMAL' | 'HARD'): string {
  if (difficulty === 'EASY') {
    return 'TINGKAT KESULITAN MUDAH (Beda Jelas): Kedua kata masih satu kelompok umum tetapi perbedaannya jelas dan mudah dideskripsikan orang awam (contoh: "Kucing" vs "Sapi", "Pisang" vs "Semangka", "Sepeda" vs "Pesawat", "Gelas" vs "Piring").';
  }
  if (difficulty === 'HARD') {
    return 'TINGKAT KESULITAN SUSAH (Sangat Mirip): Kedua kata sangat berdekatan bentuk, fungsi, rasa, atau konteksnya sehingga pemain wajib memberi petunjuk yang halus dan cerdas (contoh: "Ketoprak" vs "Gado-gado", "Es Teh" vs "Es Lemon Tea", "Kemeja" vs "Blouse", "Susu Kental Manis" vs "Susu Bubuk", "Bola Basket" vs "Bola Voli").';
  }
  return 'TINGKAT KESULITAN NORMAL (Mirip Seimbang): Kedua kata mirip tapi cukup jelas perbedaannya untuk deduksi seru (contoh: "Kopi" vs "Teh", "Bantal" vs "Guling", "Bakso" vs "Mie Ayam", "Sepatu" vs "Sandal", "Dokter" vs "Perawat", "Payung" vs "Jas Hujan").';
}

app.post('/api/generate-words', async (req, res) => {
  const rawCategory = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
  const category = (rawCategory || 'Acak Umum (Semua Topik Populer Sehari-hari)').slice(0, 80);
  const difficulty = resolveDifficulty(req.body?.difficulty);

  const rawExclude = Array.isArray(req.body?.exclude) ? req.body.exclude : [];
  const seenExclude = new Set<string>();
  const excludeList: string[] = [];
  for (const item of rawExclude) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 40);
    if (!clean) continue;
    const norm = normalizeWordKey(clean);
    if (!norm || seenExclude.has(norm)) continue;
    seenExclude.add(norm);
    excludeList.push(clean);
  }
  const boundedExclude = excludeList.slice(-60);
  const boundedExcludeSet = new Set(boundedExclude.map(normalizeWordKey));

  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY belum dikonfigurasi pada server (.env).',
    });
    return;
  }

  try {
    let lastError = 'Respons AI tidak berisi pasangan kata yang valid.';
    const difficultyGuide = getDifficultyGuide(difficulty);

    for (let attempt = 0; attempt < 2; attempt++) {
      const randomSeed = Math.floor(Math.random() * 100000);
      const retryNote =
        attempt > 0
          ? '\nPENTING: Percobaan sebelumnya menghasilkan kata kembar atau kata yang sudah terpakai. Pastikan kedua kata BERBEDA dan tidak ada di daftar larangan.'
          : '';
      const prompt = `Buat 1 pasangan kata bahasa Indonesia yang SANGAT UMUM dan POPULER untuk permainan deduksi kata "Undercover" (Variasi #${randomSeed}).
Kategori / Tema yang diminta pemain: "${category}".
${difficultyGuide}
Jangan gunakan kata-kata yang sudah pernah dipakai berikut: ${boundedExclude.join(', ') || 'tidak ada'}.${retryNote}

ATURAN MUTLAK (WAJIB DIPATUHI):
1. KATA HARUS DIKETAHUI ORANG AWAM: Pilih kata benda, makanan, minuman, hewan, profesi, tempat, atau hal sehari-hari yang 100% akrab di telinga masyarakat awam Indonesia dari segala usia. Begitu pemain membaca katanya, mereka harus langsung tahu artinya tanpa bingung.
2. DILARANG KERAS menggunakan istilah teknis, kata ilmiah, bahasa daerah yang langka, atau merek/istilah spesifik yang jarang diketahui orang umum.
3. KEDUA KATA HARUS MEMENUHI TINGKAT KESULITAN DI ATAS dan tetap berbeda satu sama lain.
4. KEDUA KATA DILARANG SAMA PERSIS (misalnya "Kopi" vs "Kopi").
5. Singkat dan jelas (maksimal 2-3 kata per istilah).`;

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: prompt,
        config: {
          temperature: attempt > 0 ? 1.1 : 1.0,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Anda adalah mesin pembuat kata AI resmi untuk game pesta Undercover Indonesia. Anda selalu memilih kata sehari-hari yang sangat familiar bagi orang awam Indonesia sesuai tingkat kemiripan yang diminta dan mengembalikan JSON murni sesuai skema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              civilian: {
                type: Type.STRING,
                description: 'Kata rahasia sehari-hari yang umum untuk mayoritas pemain Civilian',
              },
              undercover: {
                type: Type.STRING,
                description: 'Kata rahasia sehari-hari yang sesuai tingkat kemiripan namun berbeda dengan kata Civilian untuk agen Undercover',
              },
              category: {
                type: Type.STRING,
                description: 'Nama kategori singkat sesuai tema',
              },
            },
            required: ['civilian', 'undercover', 'category'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const civilian = typeof parsed.civilian === 'string' ? parsed.civilian.trim() : '';
      const undercover = typeof parsed.undercover === 'string' ? parsed.undercover.trim() : '';
      const normCiv = normalizeWordKey(civilian);
      const normUc = normalizeWordKey(undercover);

      if (!normCiv || !normUc) {
        lastError = 'Respons AI tidak berisi pasangan kata yang valid.';
        continue;
      }
      if (normCiv === normUc) {
        lastError = 'AI menghasilkan dua kata yang sama. Silakan coba lagi.';
        continue;
      }
      if (attempt === 0 && (boundedExcludeSet.has(normCiv) || boundedExcludeSet.has(normUc))) {
        lastError = 'AI mengulang kata yang sudah pernah dipakai. Silakan coba lagi.';
        continue;
      }

      res.json({
        civilian,
        undercover,
        category: String(parsed.category || category).trim().slice(0, 60),
        difficulty,
        source: 'gemini',
      });
      return;
    }

    res.status(502).json({ error: lastError });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal menghubungi Gemini AI.',
    });
  }
});

async function startServer() {
  const PORT = 3000;
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
