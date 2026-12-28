import test from "node:test";
import assert from "node:assert/strict";
import { buildMedicinePayload } from "../src/lib/medicinePayload.js";

test("medicine payload trims strings and normalizes dose amount", () => {
  const result = buildMedicinePayload({
    patientId: "patient-1",
    formValues: {
      name: "  Panadol  ",
      strength: " 500 mg ",
      dosage_form: " Tablet ",
      dose_amount: "1",
      dose_unit: " tablet ",
      route: " Oral ",
      instructions: " After food ",
    },
  });
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.payload, {
    p_medicine_id: null,
    p_patient_id: "patient-1",
    p_name: "Panadol",
    p_strength: "500 mg",
    p_dosage_form: "Tablet",
    p_dose_amount: 1,
    p_dose_unit: "tablet",
    p_route: "Oral",
    p_instructions: "After food",
    p_is_active: true,
  });
});

test("empty name, dose and unit return field-specific validation errors", () => {
  const result = buildMedicinePayload({
    patientId: "patient-1",
    formValues: { name: " ", dose_amount: "0", dose_unit: " " },
  });
  assert.equal(result.payload, null);
  assert.ok(result.errors.name);
  assert.ok(result.errors.dose_amount);
  assert.ok(result.errors.dose_unit);
});

test("medicine edits preserve the record ID and can deactivate records", () => {
  const result = buildMedicinePayload({
    patientId: "patient-1",
    medicineId: "medicine-7",
    isActive: false,
    formValues: { name: "Panadol", dose_amount: "1", dose_unit: "tablet" },
  });
  assert.equal(result.payload.p_medicine_id, "medicine-7");
  assert.equal(result.payload.p_is_active, false);
});
