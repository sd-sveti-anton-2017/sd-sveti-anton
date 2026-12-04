import mongoose from "mongoose";

// Telefon/brskalnik, ki je vklopil obvestila (Web Push).
const NarocninaSchema = new mongoose.Schema({
  endpoint: { type: String, required: true, unique: true },     // naslov, kamor pošljemo obvestilo
  kljuci:   { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
  igralec:  { type: Number, default: null },                     // kdo je (za opomnik samo tistim brez odgovora)
  napake:   { type: Number, default: 0 },                       // zaporedne neuspele pošiljke
  zadnjaNapaka: { type: String, default: "" }
}, { timestamps: true });

export default mongoose.model("Narocnina", NarocninaSchema, "narocnine");
