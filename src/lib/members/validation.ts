// Keep these character limits aligned with the Prisma Members model.
const memberFieldLimits = {
  name: 20,
  role: 20,
  desc: 4000,
  phone: 11,
  slug: 500,
  file: 200,
};

const fieldLabels = {
  name: "نام",
  role: "نقش",
  desc: "توضیحات",
  phone: "شماره تماس",
  slug: "شناسه",
  file: "نام فایل تصویر",
};

type MemberField = keyof typeof memberFieldLimits;
type TextField = Exclude<MemberField, "file">;
export type MemberFieldErrors = Partial<Record<MemberField, string>>;

function lengthError(field: MemberField, value: string) {
  const limit = memberFieldLimits[field];
  // PostgreSQL counts Unicode code points, while String.length counts UTF-16 units.
  if ([...value].length > limit) {
    return `${fieldLabels[field]} باید حداکثر ${limit.toLocaleString("fa-IR")} کاراکتر باشد.`;
  }
}

export function validateMemberForm(formData: FormData, { requirePhone = false } = {}) {
  const errors: MemberFieldErrors = {};

  function readText(field: TextField, required = true) {
    const value = formData.get(field);
    if (typeof value !== "string") {
      if (value !== null || required) {
        errors[field] = required
          ? `${fieldLabels[field]} الزامی است.`
          : `${fieldLabels[field]} باید متن باشد.`;
      }
      return null;
    }

    const error =
      required && !value.trim() ? `${fieldLabels[field]} الزامی است.` : lengthError(field, value);
    if (error) errors[field] = error;
    return value;
  }

  const name = readText("name");
  const role = readText("role");
  const desc = readText("desc");
  const phone = readText("phone", requirePhone);
  const slug = readText("slug");
  const file = formData.get("file");

  if (typeof file === "string") {
    errors.file = "تصویر پروفایل باید فایل باشد.";
    return { data: null, errors };
  }
  if (file) {
    const error = lengthError("file", file.name);
    if (error) errors.file = error;
  }

  if (
    name === null ||
    role === null ||
    desc === null ||
    slug === null ||
    Object.keys(errors).length > 0
  ) {
    return { data: null, errors };
  }

  return { data: { name, role, desc, phone, slug, file }, errors };
}
