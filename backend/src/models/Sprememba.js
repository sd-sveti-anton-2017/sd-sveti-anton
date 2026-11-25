import mongoose from "mongoose";

// Ena vrstica v zavihku Spremembe.
const SpremembaSchema = new mongoose.Schema({
  cas:          { type: Date, required: true, index: true },
  vrsta:        { type: String, required: true },     // prijava, gost, ekipe, rezultat, igralec, termin
  ime:          { type: String, default: null },      // pri prijavi: ime igralca
  status:       { type: Number, default: null },      // pri prijavi: 1, 0 ali null (X)
  admin:        { type: Boolean, default: false },
  datumTermina: { type: String, default: null },
  opis:         { type: String, default: "" }
});

export default mongoose.model("Sprememba", SpremembaSchema, "spremembe");
