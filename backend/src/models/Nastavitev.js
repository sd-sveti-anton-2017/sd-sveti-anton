import mongoose from "mongoose";

// Razne nastavitve strežnika (npr. ključi za obvestila, ki se ustvarijo sami ob prvem zagonu)
// in oznake že poslanih obvestil.
const NastavitevSchema = new mongoose.Schema({
  _id:      { type: String },
  vrednost: { type: mongoose.Schema.Types.Mixed }
}, { timestamps: true });

export default mongoose.model("Nastavitev", NastavitevSchema, "nastavitve");
