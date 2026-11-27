export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface QuestionBankItem {
  id: number;
  topic: string;
  prompt: string;
  imageUrl?: string;
  imageAlt?: string;
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter;
  explanation: string;
}

export interface SanitizedQuestion {
  id: number;
  topic: string;
  prompt: string;
  imageUrl?: string;
  imageAlt?: string;
  options: Array<{ key: OptionLetter; text: string }>;
}

/**
 * Bank Soal Resmi (30 Soal Pilihan Ganda) dari PDF Sumber Halaman 1-4,
 * beserta Kunci Jawaban & Pembahasan dari PDF Sumber Halaman 5-11.
 *
 * KEAMANAN: Kunci jawaban dan pembahasan HANYA boleh diakses oleh server dan
 * endpoint administrator guru yang terautentikasi. JANGAN PERNAH mengirim
 * field `correctOption` atau `explanation` ke frontend siswa.
 */
export const QUESTION_BANK: QuestionBankItem[] = [
  {
    id: 1,
    topic: 'Relasi dan Fungsi',
    prompt:
      'Relasi dari $A = \\{1, 2, 3\\}$ dan $B = \\{a, b, c\\}$ dinyatakan oleh pasangan $\\{(1, a), (2, b), (2, c)\\}$. Pernyataan yang benar adalah ....',
    options: {
      A: 'Relasi tersebut merupakan fungsi karena semua anggota $A$ berpasangan.',
      B: 'Relasi tersebut bukan fungsi karena anggota $2$ memiliki dua pasangan.',
      C: 'Relasi tersebut merupakan fungsi karena anggota $B$ berbeda.',
      D: 'Relasi tersebut bukan fungsi karena anggota $c$ tidak memiliki pasangan.',
      E: 'Relasi tersebut merupakan fungsi karena domain dan kodomain sama banyak.',
    },
    correctOption: 'B',
    explanation: 'Relasi bukan fungsi karena anggota 2 memiliki dua pasangan, yaitu b dan c.',
  },
  {
    id: 2,
    topic: 'Relasi, Domain, Kodomain, dan Range',
    prompt: 'Perhatikan diagram panah berikut! Range fungsi tersebut adalah ....',
    imageUrl: '/assets/diagrams/q2.png',
    imageAlt: 'Diagram panah relasi himpunan A ke himpunan B soal nomor 2',
    options: {
      A: '$\\{2, 4, 6\\}$',
      B: '$\\{2, 4, 6, 8, 10\\}$',
      C: '$\\{1, 2, 3, 4\\}$',
      D: '$\\{4, 6, 8\\}$',
      E: '$\\{1, 2, 3, 4, 6\\}$',
    },
    correctOption: 'A',
    explanation: 'Range adalah himpunan anggota kodomain yang mendapat pasangan, yaitu {2, 4, 6}.',
  },
  {
    id: 3,
    topic: 'Operasi Aljabar Fungsi',
    prompt:
      'Jika $f(x) = 3x^2 + 2x - 1$ dan $g(x) = x^2 - 2x + 4$, maka $(f - g)(x) = \\dots$',
    options: {
      A: '$2x^2 + 4x - 5$',
      B: '$2x^2 - 4x + 3$',
      C: '$4x^2 + 2x + 3$',
      D: '$2x^2 + 2x - 5$',
      E: '$3x^2 - 4x + 3$',
    },
    correctOption: 'A',
    explanation: '(f - g)(x) = (3x^2 + 2x - 1) - (x^2 - 2x + 4) = 2x^2 + 4x - 5.',
  },
  {
    id: 4,
    topic: 'Komposisi Fungsi',
    prompt: 'Diketahui $f(x) = x - 3$ dan $g(x) = x + 5$. Hasil $(f \\circ g)(x)$ adalah ....',
    options: {
      A: '$x + 2$',
      B: '$x + 8$',
      C: '$x - 8$',
      D: '$x^2 + 2x - 15$',
      E: '$2x + 2$',
    },
    correctOption: 'A',
    explanation: '(f o g)(x) = f(g(x)) = f(x + 5) = (x + 5) - 3 = x + 2.',
  },
  {
    id: 5,
    topic: 'Operasi Aljabar dan Domain Fungsi',
    prompt:
      'Jika $f(x) = x^2 - 16$ dan $g(x) = x - 4$, maka $\\left(\\dfrac{f}{g}\\right)(x)$ untuk nilai $x$ yang diperbolehkan adalah ....',
    options: {
      A: '$x + 4, \\; x \\neq 4$',
      B: '$x - 4, \\; x \\neq -4$',
      C: '$x + 4, \\; x \\neq -4$',
      D: '$x^2 + x + 4, \\; x \\neq 4$',
      E: '$x + 4$ untuk semua',
    },
    correctOption: 'A',
    explanation: '(f/g)(x) = (x^2 - 16)/(x - 4) = (x - 4)(x + 4)/(x - 4) = x + 4 dengan syarat x ≠ 4.',
  },
  {
    id: 6,
    topic: 'Komposisi Fungsi',
    prompt: 'Diketahui $f(x) = 2x + 3$ dan $g(x) = x^2 - 1$. Rumus $(f \\circ g)(x)$ adalah ....',
    options: {
      A: '$2x^2 + 1$',
      B: '$2x^2 - 1$',
      C: '$x^2 + 2$',
      D: '$2x^2 + 3$',
      E: '$x^2 - 2$',
    },
    correctOption: 'A',
    explanation: '(f o g)(x) = f(g(x)) = 2(x^2 - 1) + 3 = 2x^2 - 2 + 3 = 2x^2 + 1.',
  },
  {
    id: 7,
    topic: 'Komposisi Fungsi',
    prompt: 'Jika $f(x) = 3 - x$ dan $g(x) = 2x + 1$, nilai $(g \\circ f)(2)$ adalah ....',
    options: {
      A: '$1$',
      B: '$2$',
      C: '$3$',
      D: '$4$',
      E: '$5$',
    },
    correctOption: 'C',
    explanation: '(g o f)(2) = g(f(2)) = g(3 - 2) = g(1) = 2(1) + 1 = 3.',
  },
  {
    id: 8,
    topic: 'Penerapan Komposisi Fungsi',
    prompt:
      'Sebuah usaha daur ulang mengolah botol plastik bekas melalui dua tahap. Tahap pertama membersihkan botol dengan fungsi $f(x) = 2x + 1$. Tahap kedua mencacah plastik dengan fungsi $g(x) = x^2$. Jika berat awal botol plastik $3\\text{ kg}$, hasil akhir setelah kedua tahap adalah .... $\\text{kg}$.',
    options: {
      A: '$25$',
      B: '$36$',
      C: '$49$',
      D: '$64$',
      E: '$81$',
    },
    correctOption: 'C',
    explanation: 'f(3) = 2(3) + 1 = 7, lalu g(7) = 7^2 = 49 kg.',
  },
  {
    id: 9,
    topic: 'Menentukan Fungsi dari Komposisi',
    prompt:
      'Dalam suatu sistem, data $x$ diproses oleh fungsi $g(x) = x + 1$, kemudian oleh fungsi $f$ sehingga $(f \\circ g)(x) = \\dfrac{3x + 2}{x - 2}$, untuk $x \\neq 2$. Bentuk fungsi $f(x)$ adalah ....',
    options: {
      A: '$\\dfrac{3x - 1}{x - 3}$',
      B: '$\\dfrac{3x + 5}{x - 1}$',
      C: '$\\dfrac{3x + 2}{x - 2}$',
      D: '$\\dfrac{3x - 4}{x - 3}$',
      E: '$\\dfrac{3x + 8}{x - 4}$',
    },
    correctOption: 'A',
    explanation:
      'Misal u = x + 1 maka x = u - 1. f(u) = (3(u - 1) + 2)/((u - 1) - 2) = (3u - 1)/(u - 3). Jadi f(x) = (3x - 1)/(x - 3), x ≠ 3.',
  },
  {
    id: 10,
    topic: 'Sifat Fungsi (Injektif, Surjektif, Bijektif)',
    prompt: 'Perhatikan diagram panah berikut! Diagram tersebut menunjukkan fungsi yang ....',
    imageUrl: '/assets/diagrams/q10.png',
    imageAlt: 'Diagram panah sifat fungsi soal nomor 10',
    options: {
      A: 'Tidak injektif dan tidak surjektif',
      B: 'Injektif saja, bukan surjektif',
      C: 'Surjektif saja, bukan injektif',
      D: 'Bijektif',
      E: 'Bukan fungsi',
    },
    correctOption: 'A',
    explanation:
      'Tidak injektif (2 dan 3 memiliki bayangan sama yaitu b) dan tidak surjektif (c tidak mendapat pasangan).',
  },
  {
    id: 11,
    topic: 'Invers Fungsi',
    prompt: 'Jika $f(x) = \\dfrac{3x - 2}{x + 4}$, $x \\neq -4$, maka invers fungsi tersebut adalah ....',
    options: {
      A: '$\\dfrac{4x + 2}{3 - x}, \\; x \\neq 3$',
      B: '$\\dfrac{4x - 2}{x - 3}, \\; x \\neq 3$',
      C: '$\\dfrac{3x + 2}{4 - x}, \\; x \\neq 4$',
      D: '$\\dfrac{x + 4}{3x - 2}$',
      E: '$\\dfrac{2x - 3}{x + 4}$',
    },
    correctOption: 'A',
    explanation:
      'y(x + 4) = 3x - 2 -> x(y - 3) = -2 - 4y -> x = (4y + 2)/(3 - y). Jadi f^{-1}(x) = (4x + 2)/(3 - x), x ≠ 3.',
  },
  {
    id: 12,
    topic: 'Penerapan Komposisi Fungsi',
    prompt:
      'Seorang petani menjalankan program penghijauan dengan menanam pohon di lahan seluas $f(x) = 2x - 3$ hektar, dengan $x$ adalah jumlah kelompok penanam. Setelah perluasan, luas lahan menjadi $g(f(x)) = 3f(x) + 5$ hektar. Jika terbentuk $4$ kelompok, luas lahan setelah perluasan adalah ... hektar.',
    options: {
      A: '$23$',
      B: '$27$',
      C: '$20$',
      D: '$31$',
      E: '$33$',
    },
    correctOption: 'C',
    explanation: 'f(4) = 2(4) - 3 = 5, maka g(5) = 3(5) + 5 = 20 hektar.',
  },
  {
    id: 13,
    topic: 'Domain Fungsi',
    prompt: 'Domain fungsi $h(x) = \\dfrac{2}{x - 7}$ adalah ....',
    options: {
      A: 'Semua bilangan real',
      B: '$x > 7$',
      C: '$x < 7$',
      D: 'Semua bilangan real kecuali $x = 7$',
      E: '$x \\neq -7$',
    },
    correctOption: 'D',
    explanation: 'Syarat penyebut x - 7 ≠ 0 sehingga x ≠ 7. Domain = semua bilangan real kecuali x = 7.',
  },
  {
    id: 14,
    topic: 'Menentukan Fungsi dari Komposisi',
    prompt: 'Diketahui $f(x) = 4x - 1$ dan $(f \\circ g)(x) = 8x + 7$. Fungsi $g(x)$ adalah ....',
    options: {
      A: '$2x + 2$',
      B: '$2x - 2$',
      C: '$2x + 4$',
      D: '$4x - 2$',
      E: '$4x + 4$',
    },
    correctOption: 'A',
    explanation: 'f(g(x)) = 4g(x) - 1 = 8x + 7 -> 4g(x) = 8x + 8 -> g(x) = 2x + 2.',
  },
  {
    id: 15,
    topic: 'Menentukan Fungsi dari Komposisi',
    prompt: 'Jika diketahui $g(x) = x - 5$ dan $(f \\circ g)(x) = x^2 - 6x + 5$, rumus fungsi $f$ adalah ....',
    options: {
      A: '$x^2 - 1$',
      B: '$x^2 + 5$',
      C: '$x^2 + 4x$',
      D: '$x^2 - 10x + 25$',
      E: '$x^2 + 6x + 5$',
    },
    correctOption: 'C',
    explanation:
      'Misal u = x - 5 maka x = u + 5. f(u) = (u + 5)^2 - 6(u + 5) + 5 = u^2 + 4u. Jadi f(x) = x^2 + 4x.',
  },
  {
    id: 16,
    topic: 'Unsur-unsur Lingkaran',
    prompt: 'Perhatikan gambar berikut. Pernyataan yang benar tentang gambar tersebut adalah ....',
    imageUrl: '/assets/diagrams/q16.png',
    imageAlt: 'Lingkaran dengan titik pusat O, ruas garis AB dan CD soal nomor 16',
    options: {
      A: '$AB$ adalah tali busur',
      B: '$CD$ adalah diameter',
      C: '$AB$ adalah diameter lingkaran',
      D: '$OD$ adalah jari-jari',
      E: '$CD$ adalah busur lingkaran',
    },
    correctOption: 'C',
    explanation:
      'AB melalui titik pusat O dan menghubungkan dua titik pada lingkaran, sehingga AB adalah diameter lingkaran.',
  },
  {
    id: 17,
    topic: 'Unsur-unsur Lingkaran',
    prompt: 'Perhatikan gambar berikut. Daerah yang diarsir pada gambar tersebut disebut ....',
    imageUrl: '/assets/diagrams/q17.png',
    imageAlt: 'Lingkaran dengan daerah arsiran POQ berpusat di O soal nomor 17',
    options: {
      A: 'Tembereng',
      B: 'Juring',
      C: 'Apotema',
      D: 'Diameter',
      E: 'Garis singgung',
    },
    correctOption: 'B',
    explanation: 'Daerah yang dibatasi dua jari-jari dan sebuah busur disebut Juring.',
  },
  {
    id: 18,
    topic: 'Panjang Busur Lingkaran',
    prompt:
      'Sebuah roda sepeda memiliki jari-jari $35\\text{ cm}$. Jika roda berputar dengan sudut pusat $72^\\circ$, maka panjang busur yang ditempuh titik pada tepi roda adalah ... $\\text{cm}$. $\\left(\\pi = \\dfrac{22}{7}\\right)$',
    options: {
      A: '$22$',
      B: '$44$',
      C: '$66$',
      D: '$88$',
      E: '$110$',
    },
    correctOption: 'B',
    explanation: 's = (72/360) × 2 × (22/7) × 35 = (1/5) × 220 = 44 cm.',
  },
  {
    id: 19,
    topic: 'Luas Juring Lingkaran',
    prompt:
      'Sebuah juring lingkaran memiliki jari-jari $21\\text{ cm}$ dan sudut pusat $120^\\circ$. Luas juring tersebut $\\left(\\pi = \\dfrac{22}{7}\\right)$ adalah ... $\\text{cm}^2$.',
    options: {
      A: '$462$',
      B: '$396$',
      C: '$352$',
      D: '$308$',
      E: '$264$',
    },
    correctOption: 'A',
    explanation: 'L = (120/360) × (22/7) × 21^2 = (1/3) × 1386 = 462 cm^2.',
  },
  {
    id: 20,
    topic: 'Sudut Pusat dan Sudut Keliling',
    prompt: 'Perhatikan gambar berikut. Besar $\\angle ACB$ adalah ....',
    imageUrl: '/assets/diagrams/q20.png',
    imageAlt: 'Lingkaran berpusat di O dengan sudut AOB 150 derajat dan sudut keliling ACB soal nomor 20',
    options: {
      A: '$30^\\circ$',
      B: '$45^\\circ$',
      C: '$75^\\circ$',
      D: '$105^\\circ$',
      E: '$120^\\circ$',
    },
    correctOption: 'C',
    explanation: '∠ACB = 1/2 × ∠AOB = 1/2 × 150° = 75°.',
  },
  {
    id: 21,
    topic: 'Sudut Pusat dan Sudut Keliling',
    prompt: 'Perhatikan gambar berikut. Hasil dari $\\angle KLN + \\angle KMN$ adalah ...',
    imageUrl: '/assets/diagrams/q21.png',
    imageAlt: 'Lingkaran dengan titik pusat P, titik K, L, M, N dan sudut 42 derajat soal nomor 21',
    options: {
      A: '$112^\\circ$',
      B: '$122^\\circ$',
      C: '$132^\\circ$',
      D: '$142^\\circ$',
      E: '$96^\\circ$',
    },
    correctOption: 'E',
    explanation:
      '∠KPN = 180° - 2(42°) = 96°. ∠KLN = 1/2 × 96° = 48° dan ∠KMN = 1/2 × 96° = 48°. Jadi ∠KLN + ∠KMN = 96°.',
  },
  {
    id: 22,
    topic: 'Sudut Keliling Menghadap Diameter',
    prompt: 'Perhatikan gambar berikut. Besar $\\angle TRU$ adalah ...',
    imageUrl: '/assets/diagrams/q22.png',
    imageAlt: 'Lingkaran dengan diameter RU, pusat B, sudut 123 derajat dan 56 derajat soal nomor 22',
    options: {
      A: '$34^\\circ$',
      B: '$75^\\circ$',
      C: '$97^\\circ$',
      D: '$114^\\circ$',
      E: '$123^\\circ$',
    },
    correctOption: 'A',
    explanation: '∠RTU = 90° (menghadap diameter). ∠TRU = 180° - 90° - 56° = 34°.',
  },
  {
    id: 23,
    topic: 'Teorema Sudut pada Lingkaran',
    prompt: 'Perhatikan gambar berikut. Besar $\\angle QST$ adalah ...',
    imageUrl: '/assets/diagrams/q23.png',
    imageAlt: 'Lingkaran berdiameter PT dengan garis R-T-S segaris dan sudut 62, 50, 82 derajat soal nomor 23',
    options: {
      A: '$38^\\circ$',
      B: '$42^\\circ$',
      C: '$50^\\circ$',
      D: '$62^\\circ$',
      E: '$30^\\circ$',
    },
    correctOption: 'E',
    explanation:
      '∠PRT = 90° sehingga ∠QRT = 28°. ∠RPT = 40° = ∠RQT. Pada ΔQRT, ∠QTR = 180° - 28° - 40° = 112°, sehingga ∠QTS = 68°. Pada ΔQST, ∠QST = 180° - 82° - 68° = 30°.',
  },
  {
    id: 24,
    topic: 'Garis Singgung Lingkaran',
    prompt:
      'Perhatikan gambar berikut. Pada titik singgung $Q$, jari-jari $PQ$ dan garis singgung $m$ memenuhi hubungan ...',
    imageUrl: '/assets/diagrams/q24.png',
    imageAlt: 'Lingkaran berpusat di P dengan jari-jari PQ dan garis singgung m di titik Q soal nomor 24',
    options: {
      A: '$PQ$ sejajar $m$',
      B: '$PQ$ tegak lurus $m$',
      C: '$PQ$ sama dengan $m$',
      D: '$PQ$ membentuk sudut $60^\\circ$ dengan $m$',
      E: '$PQ$ selalu memotong $m$ di dua titik',
    },
    correctOption: 'B',
    explanation: 'Garis singgung lingkaran selalu tegak lurus terhadap jari-jari pada titik singgung (PQ ⊥ m).',
  },
  {
    id: 25,
    topic: 'Penerapan Keliling Lingkaran',
    prompt:
      'Roda sepeda berjari-jari $28\\text{ cm}$ berputar $150$ kali tanpa selip. Jarak yang ditempuh $\\left(\\pi = \\dfrac{22}{7}\\right)$ adalah ...',
    options: {
      A: '$132\\text{ m}$',
      B: '$198\\text{ m}$',
      C: '$264\\text{ m}$',
      D: '$420\\text{ m}$',
      E: '$660\\text{ m}$',
    },
    correctOption: 'C',
    explanation: 'K = 2 × (22/7) × 28 = 176 cm. Jarak = 176 × 150 = 26.400 cm = 264 m.',
  },
  {
    id: 26,
    topic: 'Segi Empat Tali Busur',
    prompt:
      'Perhatikan gambar berikut. $KLMN$ adalah segiempat tali busur dengan besar $\\angle K = 84^\\circ$. Besar $\\angle M$ adalah ...',
    imageUrl: '/assets/diagrams/q26.png',
    imageAlt: 'Segiempat tali busur KLMN pada lingkaran dengan sudut K sebesar 84 derajat soal nomor 26',
    options: {
      A: '$84^\\circ$',
      B: '$96^\\circ$',
      C: '$108^\\circ$',
      D: '$116^\\circ$',
      E: '$144^\\circ$',
    },
    correctOption: 'B',
    explanation: 'Pada segiempat tali busur, sudut berhadapan berjumlah 180°. ∠M = 180° - 84° = 96°.',
  },
  {
    id: 27,
    topic: 'Penerapan Panjang Busur',
    prompt:
      'Sebuah taman berbentuk lingkaran memiliki jari-jari $28\\text{ m}$. Sebagian tepi taman akan dipasang lampu mengikuti busur dengan sudut pusat $45^\\circ$. Jika $\\pi = \\dfrac{22}{7}$, panjang bagian tepi yang dipasangi lampu adalah ....',
    options: {
      A: '$11\\text{ m}$',
      B: '$22\\text{ m}$',
      C: '$33\\text{ m}$',
      D: '$44\\text{ m}$',
      E: '$55\\text{ m}$',
    },
    correctOption: 'B',
    explanation: 's = (45/360) × 2 × (22/7) × 28 = (1/8) × 176 = 22 m.',
  },
  {
    id: 28,
    topic: 'Tali Busur dan Apotema',
    prompt:
      'Sebuah kolam berbentuk lingkaran memiliki jari-jari $17\\text{ cm}$. Jarak titik pusat kolam ke sebuah tali busur adalah $8\\text{ cm}$. Panjang tali busur tersebut adalah ....',
    options: {
      A: '$15\\text{ cm}$',
      B: '$24\\text{ cm}$',
      C: '$30\\text{ cm}$',
      D: '$32\\text{ cm}$',
      E: '$34\\text{ cm}$',
    },
    correctOption: 'C',
    explanation: '1/2 AB = √(17^2 - 8^2) = √(289 - 64) = 15 cm, maka panjang tali busur AB = 2 × 15 = 30 cm.',
  },
  {
    id: 29,
    topic: 'Penerapan Lingkaran (Panjang Lilitan)',
    prompt:
      'Sebuah toko tanaman menyusun $10$ pot berbentuk tabung dengan alas lingkaran dalam susunan segitiga seperti gambar. Diameter alas setiap pot adalah $14\\text{ cm}$ dan setiap pot saling bersinggungan. Agar mudah dipindahkan, susunan pot diikat menggunakan pita yang melingkari bagian terluar dengan kencang. Jika $\\pi = \\dfrac{22}{7}$, panjang minimum pita yang diperlukan adalah ....',
    imageUrl: '/assets/diagrams/q29.png',
    imageAlt: 'Susunan segitiga 10 pot berbentuk lingkaran diikat pita terluar soal nomor 29',
    options: {
      A: '$140\\text{ cm}$',
      B: '$154\\text{ cm}$',
      C: '$160\\text{ cm}$',
      D: '$170\\text{ cm}$',
      E: '$182\\text{ cm}$',
    },
    correctOption: 'D',
    explanation:
      'r = 7 cm, panjang sisi segitiga pusat = 3 × 14 = 42 cm. Keliling segitiga = 3 × 42 = 126 cm. Panjang pita = 126 + 2πr = 126 + 44 = 170 cm.',
  },
  {
    id: 30,
    topic: 'Sifat Segi Empat Tali Busur',
    prompt:
      'Sebuah segi empat $PQRS$ terletak di dalam lingkaran dan keempat titik sudutnya berada pada keliling lingkaran. Berdasarkan sifat segi empat tali busur, hubungan yang benar antara sudut-sudut yang berhadapan adalah ....',
    options: {
      A: 'Jumlah sudut $P$ dan $R$ adalah $180^\\circ$',
      B: 'Jumlah sudut $P$ dan $Q$ adalah $180^\\circ$',
      C: 'Sudut $P$ selalu sama dengan sudut $Q$',
      D: 'Semua sudut besarnya $90^\\circ$',
      E: 'Jumlah seluruh sudut yang berhadapan adalah $90^\\circ$',
    },
    correctOption: 'A',
    explanation: 'Sudut-sudut yang berhadapan pada segi empat tali busur berjumlah 180° (∠P + ∠R = 180°).',
  },
];
