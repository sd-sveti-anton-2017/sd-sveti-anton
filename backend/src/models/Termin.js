import mongoose from "mongoose";

const GostSchema = new mongoose.Schema({
  id:     { type: Number, required: true },
  ime:    { type: String, required: true, maxlength: 30 },
  vratar: { type: Boolean, default: false }
}, { _id: false });

// En petkov termin (od prijav do rezultata).
const PredlogSchema = new mongoose.Schema({
  id:     { type: Number, required: true },
  avtor:  { type: String, default: "", maxlength: 40 },           // prazno = anonimen predlog
  naprava: { type: String, default: "", maxlength: 64 },         // naključna oznaka telefona (da nov predlog zamenja starega)
  crni:   { type: [Number], default: [] },
  beli:   { type: [Number], default: [] },
  cas:    { type: Date, default: null },
  status: { type: String, enum: ["pending", "accepted", "rejected", "deleted"], default: "pending" }
}, { _id: false });

const TerminSchema = new mongoose.Schema({
  datum:          { type: String, required: true, unique: true },     // "2026-11-27"
  vrsta:          { type: String, enum: ["navaden", "prijateljska"], default: "navaden" },
  nasprotnik:     { type: String, default: "" },
  dovoljeni:      { type: [Number], default: [] },                    // pri prijateljski: kdo se lahko prijavi
  odpade:         { type: Boolean, default: false },
  razlogOdpovedi: { type: String, default: "" },
  prijave:        { type: Map, of: Number, default: {} },             // id igralca → 1 pridem, 0 ne pridem
  gostje:         { type: [GostSchema], default: [] },
  ekipaCrni:      { type: [Number], default: [] },
  ekipaBeli:      { type: [Number], default: [] },
  ekipeObjavljene:{ type: Boolean, default: false },
  zakljucen:      { type: Boolean, default: false },
  zakljucenOb:    { type: Date, default: null },
  goliCrni:       { type: Number, default: null },
  goliBeli:       { type: Number, default: null },
  goliMi:         { type: Number, default: null },                    // prijateljska tekma
  goliOni:        { type: Number, default: null },
  brezRezultata:  { type: Boolean, default: false },
  razlog:         { type: String, default: "" },                      // razlog za "brez rezultata"
  prisotni:       { type: [Number], default: [] },                    // id-ji prisotnih (prijateljska / brez rezultata)
  predlogi:       { type: [PredlogSchema], default: [] }              // predlogi ekip od igralcev
}, { timestamps: true });

export default mongoose.model("Termin", TerminSchema, "termini");
