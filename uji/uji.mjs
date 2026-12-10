import { spawn } from "node:child_process";
import { WebSocket } from "ws";
import { io as ioClient } from "socket.io-client";

let lulus = 0;
let gagal = 0;

function cek(nama, kondisi) {
  if (kondisi) {
    lulus++;
    console.log(`  OK    - ${nama}`);
  } else {
    gagal++;
    console.error(`  GAGAL - ${nama}`);
  }
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function tungguSiap(url, timeoutMs = 12000) {
  const batas = Date.now() + timeoutMs;
  while (Date.now() < batas) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch {
      await delay(150);
    }
  }
  throw new Error(`Server di ${url} belum siap dalam ${timeoutMs}ms`);
}

function jalankanNode(filePath, envExtra = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [filePath], {
      cwd: process.cwd(),
      env: { ...process.env, ...envExtra },
      stdio: ["ignore", "pipe", "pipe"],
    });

    proc.once("error", reject);
    proc.once("exit", (code) => {
      if (code !== null && code !== 0 && !proc.killed) {
        reject(new Error(`${filePath} keluar dengan kode ${code}`));
      }
    });

    resolve(proc);
  });
}

async function tutupProses(proc) {
  if (!proc) return;
  proc.kill("SIGTERM");
  await delay(250);
  if (!proc.killed) {
    try {
      proc.kill("SIGKILL");
    } catch {}
  }
}

// ============================================================================
// 1. UJI 01-ws-dasar (10 cek)
// ============================================================================
async function ujiWsDasar() {
  console.log("\n--- Uji 01-ws-dasar ---");
  const port = 3101;
  const httpUrl = `http://localhost:${port}`;
  const wsUrl = `ws://localhost:${port}`;
  let proc;

  try {
    proc = await jalankanNode("01-ws-dasar/server.js", {
      WS_PORT: String(port),
    });
    await tungguSiap(httpUrl);

    const resRoot = await fetch(httpUrl);
    cek("01-ws-dasar: GET / mengembalikan 200", resRoot.status === 200);

    const res404 = await fetch(`${httpUrl}/tidak-ada`);
    cek(
      "01-ws-dasar: path tidak dikenal mengembalikan 404",
      res404.status === 404,
    );

    const pesanA = [];
    const pesanB = [];

    const wsA = new WebSocket(wsUrl);
    const wsB = new WebSocket(wsUrl);

    wsA.on("message", (d) => pesanA.push(JSON.parse(d.toString())));
    wsB.on("message", (d) => pesanB.push(JSON.parse(d.toString())));

    await Promise.all([
      new Promise((r) => wsA.once("open", r)),
      new Promise((r) => wsB.once("open", r)),
    ]);

    await delay(150);
    cek(
      "01-ws-dasar: wsA menerima pesan selamat-datang",
      pesanA.some((m) => m.type === "selamat-datang"),
    );
    cek(
      "01-ws-dasar: update online diterima client",
      pesanA.some((m) => m.type === "online") &&
        pesanB.some((m) => m.type === "online"),
    );

    wsA.send(JSON.stringify({ type: "chat", text: "Halo semua" }));
    await delay(200);
    cek(
      "01-ws-dasar: pesan chat di-broadcast ke wsA",
      pesanA.some((m) => m.type === "chat" && m.text === "Halo semua"),
    );
    cek(
      "01-ws-dasar: pesan chat di-broadcast ke wsB",
      pesanB.some((m) => m.type === "chat" && m.text === "Halo semua"),
    );

    wsA.send("ini bukan json");
    await delay(200);
    cek(
      "01-ws-dasar: teks non-JSON membalas type error",
      pesanA.some((m) => m.type === "error"),
    );

    wsB.close();
    await delay(200);
    cek(
      "01-ws-dasar: wsB berstatus CLOSED setelah ditutup",
      wsB.readyState === WebSocket.CLOSED,
    );
    cek(
      "01-ws-dasar: wsA tetap OPEN setelah wsB keluar",
      wsA.readyState === WebSocket.OPEN,
    );

    wsA.close();
    await delay(150);
    cek(
      "01-ws-dasar: wsA berstatus CLOSED setelah ditutup",
      wsA.readyState === WebSocket.CLOSED,
    );
  } catch (err) {
    console.error("Error ujiWsDasar:", err.message);
    for (let i = 0; i < 10; i++) cek("01-ws-dasar fallback gagal", false);
  } finally {
    await tutupProses(proc);
  }
}

// ============================================================================
// 2. UJI 02-chat (13 cek)
// ============================================================================
async function ujiChat() {
  console.log('\n--- Uji 02-chat ---');
  const port = 3102;
  const url = `http://localhost:${port}`;
  let proc;

  try {
    proc = await jalankanNode('02-chat/server.js', { CHAT_PORT: String(port) });
    await tungguSiap(url);

    const resHtml = await fetch(url);
    cek('02-chat: GET / mengembalikan 200', resHtml.status === 200);

    // Nama tidak valid harus ditolak middleware (connect_error, tanpa reconnect)
    const invalidSock = ioClient(url, { auth: { nama: 'A' }, reconnection: false });
    const errInvalid = await new Promise((resolve) => {
      invalidSock.on('connect_error', (e) => resolve(e));
      invalidSock.on('connect', () => resolve(null));
    });
    invalidSock.close();
    cek('02-chat: nama < 2 karakter ditolak middleware', Boolean(errInvalid?.message));

    const rina = ioClient(url, { auth: { nama: 'Rina' } });
    const sari = ioClient(url, { auth: { nama: 'Sari' } });
    const budi = ioClient(url, { auth: { nama: 'Budi' } });

    await Promise.all([
      new Promise((r) => rina.on('connect', r)),
      new Promise((r) => sari.on('connect', r)),
      new Promise((r) => budi.on('connect', r)),
    ]);

    cek('02-chat: Rina terhubung', rina.connected);
    cek('02-chat: Sari terhubung', sari.connected);
    cek('02-chat: Budi terhubung', budi.connected);

    const pesanRina = [];
    const pesanSari = [];

    rina.on('chat', (p) => pesanRina.push(p));
    sari.on('chat', (p) => pesanSari.push(p));

    const ackRina = await rina.emitWithAck('join', 'ti-5a');
    const ackSari = await sari.emitWithAck('join', 'umum');
    const ackBudi = await budi.emitWithAck('join', 'ti-5a');
    const ackRoomSalah = await rina.emitWithAck('join', 'room-tidak-ada');

    cek('02-chat: join room valid mengembalikan ok: true', ackRina?.ok === true && ackSari?.ok === true && ackBudi?.ok === true);
    cek('02-chat: join room tidak dikenal mengembalikan ok: false', ackRoomSalah?.ok === false);

    // Budi berada di room yang sama ('ti-5a') dengan Rina sehingga menerima event 'mengetik'
    const mengetikTerjadi = new Promise((resolve) => {
      budi.once('mengetik', (m) => resolve(m));
    });

    rina.emit('mengetik', true);
    const dataMengetik = await Promise.race([
      mengetikTerjadi,
      delay(1000).then(() => null),
    ]);
    cek(
      '02-chat: indikator mengetik diterima anggota lain',
      Boolean(dataMengetik && dataMengetik.nama === 'Rina' && dataMengetik.aktif === true)
    );

    const ackChat = await rina.emitWithAck('chat', 'Selamat pagi');
    await delay(200);
    cek('02-chat: kirim chat mengembalikan ack ok: true & id', ackChat?.ok === true && Boolean(ackChat?.id));
    cek('02-chat: Rina menerima pesan sendiri di ti-5a', pesanRina.some((p) => p.text === 'Selamat pagi' && p.nama === 'Rina'));
    cek('02-chat: Sari di room umum TIDAK menerima pesan ti-5a', pesanSari.length === 0);

    await budi.emitWithAck('chat', 'Halo Rina');
    await delay(200);

    cek('02-chat: Budi di room ti-5a mengirim pesan ke Rina', pesanRina.some((p) => p.text === 'Halo Rina' && p.nama === 'Budi'));

    const ackKosong = await budi.emitWithAck('chat', '   ');
    cek('02-chat: pesan kosong ditolak dengan ok: false', ackKosong?.ok === false);

    budi.disconnect();
    rina.disconnect();
    sari.disconnect();
    await delay(150);
    cek('02-chat: koneksi client tertutup bersih', !rina.connected && !sari.connected && !budi.connected);
  } catch (err) {
    console.error('Error ujiChat:', err.message);
    for (let i = 0; i < 13; i++) cek('02-chat fallback gagal', false);
  } finally {
    await tutupProses(proc);
  }
}

// ============================================================================
// 3. UJI 03-notifikasi (12 cek)
// ============================================================================
async function ujiNotifikasi() {
  console.log("\n--- Uji 03-notifikasi ---");
  const url = "http://localhost:3003";
  let proc;

  try {
    proc = await jalankanNode("03-notifikasi/server.js");
    await tungguSiap(`${url}/api/v1/surat`);

    const resSurat = await fetch(`${url}/api/v1/surat`);
    cek(
      "03-notifikasi: GET /api/v1/surat mengembalikan 200",
      resSurat.status === 200,
    );

    const adminSock = ioClient(url);
    const sitiSock = ioClient(url);
    const dewiSock = ioClient(url);

    await Promise.all([
      new Promise((r) => adminSock.on("connect", r)),
      new Promise((r) => sitiSock.on("connect", r)),
      new Promise((r) => dewiSock.on("connect", r)),
    ]);

    const ackAdmin = await adminSock.emitWithAck("gabung", { peran: "admin" });
    const ackSiti = await sitiSock.emitWithAck("gabung", {
      peran: "mahasiswa",
      nim: "2201002",
    });
    const ackDewi = await dewiSock.emitWithAck("gabung", {
      peran: "mahasiswa",
      nim: "2201004",
    });
    const ackInvalid = await sitiSock.emitWithAck("gabung", {
      peran: "mahasiswa",
      nim: "xyz",
    });

    cek(
      "03-notifikasi: gabung admin masuk room admin",
      ackAdmin?.ok === true && ackAdmin.rooms.includes("admin"),
    );
    cek(
      "03-notifikasi: gabung mahasiswa 2201002 masuk mhs:2201002",
      ackSiti?.ok === true && ackSiti.rooms.includes("mhs:2201002"),
    );
    cek(
      "03-notifikasi: gabung mahasiswa 2201004 masuk mhs:2201004",
      ackDewi?.ok === true && ackDewi.rooms.includes("mhs:2201004"),
    );
    cek("03-notifikasi: NIM tidak valid ditolak", ackInvalid?.ok === false);

    const notifAdmin = [];
    const notifSiti = [];
    const notifDewi = [];

    adminSock.on("surat:status", (e) => notifAdmin.push(e));
    sitiSock.on("surat:status", (e) => notifSiti.push(e));
    dewiSock.on("surat:status", (e) => notifDewi.push(e));

    const resPatch = await fetch(`${url}/api/v1/surat/2/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "selesai", catatan: "Sudah selesai" }),
    });
    await delay(200);

    cek(
      "03-notifikasi: PATCH /api/v1/surat/2/status mengembalikan 200",
      resPatch.status === 200,
    );
    cek(
      "03-notifikasi: admin & Siti menerima notifikasi, Dewi tidak",
      notifAdmin.length >= 1 && notifSiti.length >= 1 && notifDewi.length === 0,
    );

    const resNoKey = await fetch(`${url}/api/v1/webhook/status-surat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "surat.status_berubah",
        data: { nim: "2201004", status: "diproses" },
      }),
    });
    cek(
      "03-notifikasi: webhook tanpa X-API-Key mengembalikan 401",
      resNoKey.status === 401,
    );

    const resWebhook = await fetch(`${url}/api/v1/webhook/status-surat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": "rahasia-demo",
      },
      body: JSON.stringify({
        event: "surat.status_berubah",
        data: {
          id: 9,
          nomor: "SRT/0009/2026",
          nama: "Dewi Lestari",
          nim: "2201004",
          status: "diproses",
          catatan: "Dari webhook",
        },
      }),
    });
    await delay(200);

    cek(
      "03-notifikasi: webhook valid mengembalikan 202",
      resWebhook.status === 202,
    );
    cek(
      "03-notifikasi: Dewi menerima notifikasi sumber webhook",
      notifDewi.some(
        (e) => e.sumber === "webhook" && String(e.nim) === "2201004",
      ),
    );
    cek(
      "03-notifikasi: Siti tidak menerima notifikasi milik Dewi",
      !notifSiti.some((e) => String(e.nim) === "2201004"),
    );

    adminSock.disconnect();
    sitiSock.disconnect();
    dewiSock.disconnect();
    await delay(150);
  } catch (err) {
    console.error("Error ujiNotifikasi:", err.message);
    for (let i = 0; i < 12; i++) cek("03-notifikasi fallback gagal", false);
  } finally {
    await tutupProses(proc);
  }
}

async function jalankanSemua() {
  await ujiWsDasar();
  await ujiChat();
  await ujiNotifikasi();

  console.log(`\nHASIL: ${lulus} OK, ${gagal} GAGAL`);
  process.exit(gagal === 0 ? 0 : 1);
}

jalankanSemua();
