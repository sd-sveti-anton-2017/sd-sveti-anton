import mongoose from "mongoose";

// En igralec kluba (stalni član). Gostje niso tukaj, ampak pri posameznem terminu.
const IgralecSchema = new mongoose.Schema({
  id:      { type: Number, required: true, unique: true },   // številka igralca (1, 2, 3 …)
  ime:     { type: String, required: true, trim: true, maxlength: 40 },
  vratar:  { type: Boolean, default: false },
  aktiven: { type: Boolean, default: true }                  // false = odstranjen (zgodovina ostane)
}, { timestamps: true });

export default mongoose.model("Igralec", IgralecSchema, "igralci");
