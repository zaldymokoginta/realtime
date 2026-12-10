import express from "express";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";

const PORT = Number(process.env.CHAT_PORT ?? 3002);
const ROOMS = ["umum", "ti-5a", "ti-5b"];
const MAKS_RIWAYAT = 50;

const app = express();
app.use(express.static(fileURLToPath(new URL("./public", import.meta.url))));

const server = createServer(app); // Express dan Socket.IO berbagi satu HTTP server
const io = new Server(server); // juga menyajikan /socket.io/socket.io.js

// Riwayat di memori (hilang saat restart). Latihan: simpan ke database.
const riwayat = new Map(ROOMS.map((room) => [room, []]));

// ---------- MIDDLEWARE: dijalankan saat client mencoba terhubung ----------
io.use((socket, next) => {
  const nama = String(socket.handshake.auth?.nama ?? "").trim();
  if (nama.length < 2 || nama.length > 20) {
    return next(new Error("Nama harus 2-20 karakter.")); // client menerima connect_error
  }
  socket.data.nama = nama;
  next();
});

io.on("connection", (socket) => {
  const { nama } = socket.data;
  console.log(`[+] ${nama} terhubung (${socket.id})`);
  socket.emit("rooms", ROOMS);

  // Di dalam io.on('connection', (socket) => { ... })
  socket.data.timestamps = [];

  socket.on("chat:message", (payload, ack) => {
    const now = Date.now();
    const windowMs = 10_000;
    const maxMsgs = 5;

    // Simpan hanya pengiriman dalam 10 detik terakhir
    socket.data.timestamps = socket.data.timestamps.filter(
      (t) => now - t < windowMs,
    );

    if (socket.data.timestamps.length >= maxMsgs) {
      if (typeof ack === "function") {
        return ack({ ok: false, error: "Terlalu cepat, tunggu sebentar." });
      }
      return;
    }

    socket.data.timestamps.push(now);
    // ... proses & broadcast pesan normal ...

    if (typeof ack === "function") {
      ack({ ok: true });
    }
  });

  // ---------- Bergabung ke room. "ack" = callback balasan ke pengirim ----------
  socket.on("join", async (room, ack) => {
    if (typeof ack !== "function") return;
    if (!ROOMS.includes(room))
      return ack({ ok: false, message: "Room tidak ditemukan." });

    const lama = socket.data.room;
    if (lama === room) return ack({ ok: true, riwayat: riwayat.get(room) });
    if (lama) {
      socket.leave(lama);
      kirimSistem(lama, `${nama} pindah ke #${room}`);
      await kirimOnline(lama);
    }

    socket.join(room);
    socket.data.room = room;
    ack({ ok: true, riwayat: riwayat.get(room) }); // riwayat untuk yang baru masuk
    kirimSistem(room, `${nama} bergabung`);
    await kirimOnline(room);
  });

  // ---------- Pesan chat ----------
  socket.on("chat", (teks, ack) => {
    if (typeof ack !== "function") ack = () => {};
    const room = socket.data.room;
    const text = String(teks ?? "").trim();

    if (!room)
      return ack({ ok: false, message: "Pilih room terlebih dahulu." });
    if (text === "" || text.length > 500)
      return ack({ ok: false, message: "Pesan harus 1-500 karakter." });

    const pesan = {
      id: randomUUID(),
      room,
      nama,
      text,
      waktu: new Date().toISOString(),
    };
    const daftar = riwayat.get(room);
    daftar.push(pesan);
    if (daftar.length > MAKS_RIWAYAT) daftar.shift();

    io.to(room).emit("chat", pesan); // ke SEMUA anggota room, termasuk pengirim
    ack({ ok: true, id: pesan.id }); // konfirmasi ke pengirim
  });

  // ---------- Mengetik: ke anggota room LAIN (bukan pengirim) ----------
  socket.on("mengetik", (aktif) => {
    if (socket.data.room)
      socket
        .to(socket.data.room)
        .emit("mengetik", { nama, aktif: Boolean(aktif) });
  });

  socket.on("disconnect", async (alasan) => {
    console.log(`[-] ${nama} putus: ${alasan}`);
    const room = socket.data.room;
    if (room) {
      kirimSistem(room, `${nama} keluar`);
      await kirimOnline(room);
    }
  });
});

function kirimSistem(room, text) {
  io.to(room).emit("sistem", { text, waktu: new Date().toISOString() });
}

/** Kirim daftar nama yang sedang ada di room. */
async function kirimOnline(room) {
  const sockets = await io.in(room).fetchSockets();
  io.to(room).emit(
    "online",
    sockets.map((s) => s.data.nama),
  );
}

server.listen(PORT, () =>
  console.log(`02 Chat Socket.IO -> http://localhost:${PORT}`),
);

export { server, io };
