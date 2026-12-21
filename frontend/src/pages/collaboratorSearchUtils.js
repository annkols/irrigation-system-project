// Wyszukiwanie współpracowników jak w Outlooku: po imieniu i nazwisku
// albo po adresie e-mail.
// - imię i nazwisko: każde słowo z zapytania musi w nich występować,
//   więc "anna kol" znajdzie Annę Kolanoś,
// - e-mail: wystarczy fragment adresu, np. "9899" albo "9899@gmail".

export const getFullName = (user) =>
  [user?.first_name, user?.last_name]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(" ");

export const matchesUserName = (user, query) => {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return false;

  const email = (user?.email ?? "").trim().toLowerCase();
  if (email.includes(normalizedQuery)) return true;

  const fullName = getFullName(user).toLowerCase();
  if (!fullName) return false;

  return normalizedQuery
    .split(/\s+/)
    .every((term) => fullName.includes(term));
};

export const getUserLabel = (user) =>
  getFullName(user) || user?.email || user?.username || "";
