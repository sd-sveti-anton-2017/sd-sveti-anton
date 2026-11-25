import mongoose from "mongoose";

// Števec za nove številke igralcev in gostov.
const StevecSchema = new mongoose.Schema({
  _id:      { type: String },
  vrednost: { type: Number, required: true }
});

export default mongoose.model("Stevec", StevecSchema, "stevci");
