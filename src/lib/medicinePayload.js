export function buildMedicinePayload({
  patientId,
  medicineId = null,
  formValues = {},
  isActive = true,
}) {
  const errors = {};
  const name = String(formValues.name ?? "").trim();
  const strength = String(formValues.strength ?? "").trim();
  const dosageForm = String(formValues.dosage_form ?? "").trim();
  const doseRaw = String(formValues.dose_amount ?? "").trim();
  const doseAmount = Number(doseRaw);
  const doseUnit = String(formValues.dose_unit ?? "").trim();
  const route = String(formValues.route ?? "Oral").trim() || "Oral";
  const instructions = String(formValues.instructions ?? "").trim();

  if (!patientId) errors.patientId = "Select a patient before saving a medicine.";
  if (!name) errors.name = "Enter the medicine name.";
  if (!doseRaw || !Number.isFinite(doseAmount) || doseAmount <= 0) {
    errors.dose_amount = "Enter a dose greater than zero.";
  }
  if (!doseUnit) errors.dose_unit = "Enter the dose unit (for example, tablet or mL).";
  if (route.length > 80) errors.route = "Route must be 80 characters or fewer.";
  if (name.length > 160) errors.name = "Medicine name must be 160 characters or fewer.";
  if (strength.length > 120) errors.strength = "Strength must be 120 characters or fewer.";
  if (dosageForm.length > 80) errors.dosage_form = "Dosage form must be 80 characters or fewer.";
  if (instructions.length > 2000) errors.instructions = "Instructions must be 2,000 characters or fewer.";

  if (Object.keys(errors).length) return { payload: null, errors };

  return {
    errors: {},
    payload: {
      p_medicine_id: medicineId || null,
      p_patient_id: patientId,
      p_name: name,
      p_strength: strength || null,
      p_dosage_form: dosageForm || null,
      p_dose_amount: doseAmount,
      p_dose_unit: doseUnit,
      p_route: route,
      p_instructions: instructions || null,
      p_is_active: Boolean(isActive),
    },
  };
}
