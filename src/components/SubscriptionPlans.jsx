import React, { useState, useEffect, useMemo } from "react";
import {
  getSubscriptionPlans,
  createSubscriptionPlan,
  updateSubscriptionPlan,
  deleteSubscriptionPlan,
  getAllSeries,
} from "../services/api";
import {
  Plus,
  Pencil,
  Trash2,
  CheckCircle,
  XCircle,
  Loader2,
  CreditCard,
  ToggleLeft,
  ToggleRight,
  AlertTriangle,
  Film,
  Users,
  Layers,
  Search,
} from "lucide-react";

const emptyForm = {
  name: "",
  description: "",
  monthlyPrice: "",
  quarterlyPrice: "",
  sortOrder: "",
  active: true,
  allSeries: false,
  seriesIds: [],
};

const formatPrice = (price) => {
  if (!price && price !== 0) return "—";
  return Number(price).toLocaleString("uz-UZ") + " so'm";
};

const imageUrl = (path) => {
  if (!path) return "";
  if (/^https?:\/\//.test(path)) return path;
  return `${process.env.REACT_APP_API_URL || "https://api.tarixiykinolar.uz"}${path}`;
};

const STATUS_LABELS = {
  PUBLISHED: "Efirda",
  COMING_SOON: "Tez kunda",
};

const SubscriptionPlans = () => {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [formData, setFormData] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'success'|'error', text }
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [allSeriesList, setAllSeriesList] = useState([]);
  const [seriesQuery, setSeriesQuery] = useState("");

  const loadPlans = async () => {
    setLoading(true);
    try {
      const data = await getSubscriptionPlans();
      setPlans(data);
    } catch (err) {
      setMessage({ type: "error", text: String(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
    getAllSeries()
      .then((data) => setAllSeriesList(Array.isArray(data) ? data : []))
      .catch(() => setAllSeriesList([]));
  }, []);

  const seriesById = useMemo(() => {
    const map = {};
    allSeriesList.forEach((s) => {
      map[s.id] = s;
    });
    return map;
  }, [allSeriesList]);

  const filteredSeries = useMemo(() => {
    const q = seriesQuery.trim().toLowerCase();
    if (!q) return allSeriesList;
    return allSeriesList.filter((s) => (s.title || "").toLowerCase().includes(q));
  }, [allSeriesList, seriesQuery]);

  const openCreate = () => {
    setEditingPlan(null);
    setFormData(emptyForm);
    setSeriesQuery("");
    setShowForm(true);
    setMessage(null);
  };

  const openEdit = (plan) => {
    setEditingPlan(plan);
    setFormData({
      name: plan.name || "",
      description: plan.description || "",
      monthlyPrice: plan.monthlyPrice ?? "",
      quarterlyPrice: plan.quarterlyPrice ?? "",
      sortOrder: plan.sortOrder ?? "",
      active: plan.active ?? true,
      allSeries: plan.allSeries ?? false,
      seriesIds: plan.seriesIds || [],
    });
    setSeriesQuery("");
    setShowForm(true);
    setMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingPlan(null);
    setFormData(emptyForm);
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const toggleSeries = (id) => {
    setFormData((prev) => ({
      ...prev,
      seriesIds: prev.seriesIds.includes(id)
        ? prev.seriesIds.filter((x) => x !== id)
        : [...prev.seriesIds, id],
    }));
  };

  const selectVisible = (select) => {
    const ids = filteredSeries.map((s) => s.id);
    setFormData((prev) => ({
      ...prev,
      seriesIds: select
        ? Array.from(new Set([...prev.seriesIds, ...ids]))
        : prev.seriesIds.filter((x) => !ids.includes(x)),
    }));
  };

  const emptyPlan = !formData.allSeries && formData.seriesIds.length === 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData.monthlyPrice === "" && formData.quarterlyPrice === "") {
      setMessage({ type: "error", text: "Kamida bitta narx (1 oylik yoki 3 oylik) kiriting." });
      return;
    }
    if (formData.active && emptyPlan && !window.confirm(
      "Tarifga bitta ham serial tanlanmagan. Faol qilsangiz, foydalanuvchilar hech narsa ochmaydigan tarifga pul to'lashi mumkin. Baribir saqlaysizmi?"
    )) {
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const payload = {
        name: formData.name.trim(),
        description: formData.description.trim() || null,
        monthlyPrice: formData.monthlyPrice !== "" ? Number(formData.monthlyPrice) : null,
        quarterlyPrice: formData.quarterlyPrice !== "" ? Number(formData.quarterlyPrice) : null,
        sortOrder: formData.sortOrder !== "" ? Number(formData.sortOrder) : null,
        active: formData.active,
        allSeries: formData.allSeries,
        seriesIds: formData.seriesIds,
      };

      if (editingPlan) {
        await updateSubscriptionPlan(editingPlan.id, payload);
        setMessage({ type: "success", text: "Tarif muvaffaqiyatli yangilandi." });
      } else {
        await createSubscriptionPlan(payload);
        setMessage({ type: "success", text: "Yangi tarif qo'shildi." });
      }
      closeForm();
      await loadPlans();
    } catch (err) {
      setMessage({ type: "error", text: String(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (plan) => {
    try {
      await updateSubscriptionPlan(plan.id, {
        name: plan.name,
        description: plan.description,
        monthlyPrice: plan.monthlyPrice,
        quarterlyPrice: plan.quarterlyPrice,
        sortOrder: plan.sortOrder,
        active: !plan.active,
        allSeries: plan.allSeries,
        seriesIds: plan.seriesIds || [],
      });
      setMessage({
        type: "success",
        text: `"${plan.name}" ${!plan.active ? "sotuvga chiqarildi" : "sotuvdan olindi"}.`,
      });
      await loadPlans();
    } catch (err) {
      setMessage({ type: "error", text: String(err) });
    }
  };

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await deleteSubscriptionPlan(id);
      setPlans((prev) => prev.filter((p) => p.id !== id));
      setMessage({ type: "success", text: "Tarif o'chirildi." });
    } catch (err) {
      setMessage({ type: "error", text: String(err) });
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const planSeriesTitles = (plan) =>
    (plan.seriesIds || []).map((id) => seriesById[id]?.title).filter(Boolean);

  return (
    <div className="min-h-screen bg-[#0f111a] text-white p-4 sm:p-6 lg:p-8 lg:ml-64">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-indigo-400 flex items-center gap-2">
              <CreditCard className="w-8 h-8" />
              Tariflar
            </h1>
            <p className="text-gray-400 text-sm mt-1">
              Har bir tarifning o'z narxi va o'z seriallar ro'yxati bor. Serial bir nechta tarifda bo'lishi
              va o'zining alohida narxiga ham ega bo'lishi mumkin.
            </p>
          </div>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl font-medium transition shadow-lg shadow-indigo-500/30 flex-shrink-0"
          >
            <Plus className="w-5 h-5" />
            Yangi Tarif
          </button>
        </div>

        {/* Global Message */}
        {message && !showForm && (
          <div
            className={`mb-6 p-3 rounded-lg flex items-center gap-2 text-sm font-medium ${
              message.type === "success"
                ? "bg-green-900/40 border border-green-600 text-green-300"
                : "bg-red-900/40 border border-red-600 text-red-300"
            }`}
          >
            {message.type === "success" ? (
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 flex-shrink-0" />
            )}
            {message.text}
          </div>
        )}

        {/* Create / Edit Form */}
        {showForm && (
          <div className="mb-8 bg-[#1c1e2c] border border-gray-700 rounded-2xl p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-gray-100 mb-5">
              {editingPlan ? "Tarifni tahrirlash" : "Yangi tarif qo'shish"}
            </h2>

            {message && (
              <div
                className={`mb-4 p-3 rounded-lg text-sm font-medium flex items-center gap-2 ${
                  message.type === "success"
                    ? "bg-green-900/40 border border-green-600 text-green-300"
                    : "bg-red-900/40 border border-red-600 text-red-300"
                }`}
              >
                {message.type === "success" ? (
                  <CheckCircle className="w-4 h-4 flex-shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 flex-shrink-0" />
                )}
                {message.text}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">
                  Tarif nomi <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Masalan: Turk seriallari"
                  className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">
                  Tavsif <span className="text-gray-500 text-xs">(ixtiyoriy)</span>
                </label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleChange}
                  rows={2}
                  placeholder="Tarif qamrovi, imtiyozlar haqida qisqacha..."
                  className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              {/* Prices */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1.5">
                    1 oylik narx (so'm)
                  </label>
                  <input
                    type="number"
                    name="monthlyPrice"
                    min="0"
                    value={formData.monthlyPrice}
                    onChange={handleChange}
                    placeholder="Masalan: 50000"
                    className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1.5">
                    3 oylik narx (so'm)
                  </label>
                  <input
                    type="number"
                    name="quarterlyPrice"
                    min="0"
                    value={formData.quarterlyPrice}
                    onChange={handleChange}
                    placeholder="Masalan: 130000"
                    className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1.5">
                    Tartib raqami <span className="text-gray-500 text-xs">(ixtiyoriy)</span>
                  </label>
                  <input
                    type="number"
                    name="sortOrder"
                    value={formData.sortOrder}
                    onChange={handleChange}
                    placeholder="1 — ilovada birinchi"
                    className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* All series toggle */}
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  name="allSeries"
                  checked={formData.allSeries}
                  onChange={handleChange}
                  className="sr-only"
                />
                {formData.allSeries ? (
                  <ToggleRight className="w-9 h-9 text-teal-400" />
                ) : (
                  <ToggleLeft className="w-9 h-9 text-gray-500" />
                )}
                <span className="text-sm text-gray-300">
                  <span className={formData.allSeries ? "text-teal-300 font-medium" : "text-gray-400"}>
                    Hamma serial
                  </span>{" "}
                  — tarifga barcha seriallar kiradi, keyin qo'shiladigan yangilari ham avtomatik
                </span>
              </label>

              {/* Series picker */}
              {!formData.allSeries && (
                <div className="border border-gray-700 rounded-xl p-4 bg-[#0f111a]/60">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-sm font-medium text-gray-300 flex items-center gap-2">
                      <Film className="w-4 h-4 text-indigo-400" />
                      Tarifga kiradigan seriallar:{" "}
                      <b className="text-white">{formData.seriesIds.length} ta</b>
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => selectVisible(true)}
                        className="px-2.5 py-1 text-xs rounded-md bg-gray-700 hover:bg-gray-600"
                      >
                        Hammasini belgilash
                      </button>
                      <button
                        type="button"
                        onClick={() => selectVisible(false)}
                        className="px-2.5 py-1 text-xs rounded-md bg-gray-700 hover:bg-gray-600"
                      >
                        Belgini olib tashlash
                      </button>
                    </div>
                  </div>
                  <div className="relative mb-3">
                    <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={seriesQuery}
                      onChange={(e) => setSeriesQuery(e.target.value)}
                      placeholder="Serial nomi bo'yicha qidirish..."
                      className="w-full pl-9 p-2 bg-[#0f111a] border border-gray-600 rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                    {filteredSeries.map((s) => {
                      const checked = formData.seriesIds.includes(s.id);
                      const hidden = !STATUS_LABELS[s.status];
                      return (
                        <label
                          key={s.id}
                          className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer border transition ${
                            checked
                              ? "bg-indigo-600/20 border-indigo-500/50"
                              : "bg-gray-800/40 border-transparent hover:bg-gray-800"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSeries(s.id)}
                            className="w-4 h-4 accent-indigo-500"
                          />
                          {s.imagePath ? (
                            <img src={imageUrl(s.imagePath)} alt="" className="w-8 h-11 object-cover rounded flex-shrink-0" />
                          ) : (
                            <div className="w-8 h-11 bg-gray-700 rounded flex-shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm text-white truncate">{s.title}</div>
                            <div className="text-[11px] text-gray-500">
                              {hidden ? "Ilovada ko'rinmaydi" : STATUS_LABELS[s.status]}
                              {s.monthlyPrice != null && ` · alohida: ${formatPrice(s.monthlyPrice)}`}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                    {filteredSeries.length === 0 && (
                      <p className="text-sm text-gray-500 col-span-full text-center py-4">Serial topilmadi</p>
                    )}
                  </div>
                </div>
              )}

              {/* Active toggle */}
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  name="active"
                  checked={formData.active}
                  onChange={handleChange}
                  className="sr-only"
                />
                {formData.active ? (
                  <ToggleRight className="w-9 h-9 text-indigo-400" />
                ) : (
                  <ToggleLeft className="w-9 h-9 text-gray-500" />
                )}
                <span className="text-sm text-gray-300">
                  {formData.active ? (
                    <span className="text-green-400 font-medium">Sotuvda</span>
                  ) : (
                    <span className="text-gray-400">Sotuvda emas</span>
                  )}{" "}
                  — foydalanuvchilar bu tarifni {formData.active ? "sotib oladi" : "sotib ololmaydi"}. Allaqachon
                  sotib olganlarning obunasi muddati tugaguncha ishlayveradi.
                </span>
              </label>
              {formData.active && emptyPlan && (
                <p className="flex items-start gap-2 text-xs text-yellow-400 bg-yellow-900/20 border border-yellow-700/40 rounded-lg p-3">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  Tarifga bitta ham serial tanlanmagan — u hech narsani ochmaydi.
                </p>
              )}

              {/* Buttons */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeForm}
                  className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-medium transition"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium transition flex items-center gap-2 disabled:opacity-60 shadow-lg shadow-indigo-500/30"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saqlanmoqda...
                    </>
                  ) : (
                    "Saqlash"
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Plans list */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
          </div>
        ) : plans.length === 0 ? (
          <div className="text-center py-20 text-gray-500">
            <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-lg">Hali tariflar yo'q.</p>
            <p className="text-sm mt-1">"Yangi Tarif" tugmasini bosib birinchisini qo'shing.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {plans.map((plan) => {
              const titles = planSeriesTitles(plan);
              const empty = !plan.allSeries && (plan.seriesIds || []).length === 0;
              return (
                <div
                  key={plan.id}
                  className={`bg-[#1c1e2c] border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-4 shadow-lg transition hover:border-indigo-600/50 ${
                    plan.active ? "border-gray-700" : "border-gray-700/40 opacity-70"
                  }`}
                >
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="text-lg font-bold text-white truncate">{plan.name}</h3>
                      {plan.active ? (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-green-900/50 text-green-400 border border-green-700 flex-shrink-0">
                          Sotuvda
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-gray-700 text-gray-400 border border-gray-600 flex-shrink-0">
                          Sotuvda emas
                        </span>
                      )}
                      {plan.allSeries && (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-teal-500/20 text-teal-300 border border-teal-500/40 flex-shrink-0 flex items-center gap-1">
                          <Layers className="w-3 h-3" /> Hamma serial
                        </span>
                      )}
                      {plan.sortOrder != null && (
                        <span className="text-xs text-gray-500">#{plan.sortOrder}</span>
                      )}
                    </div>
                    {plan.description && <p className="text-gray-400 text-sm mb-2">{plan.description}</p>}
                    {plan.allSeries ? (
                      <p className="flex items-start gap-1.5 text-xs text-gray-400 mb-2">
                        <Film className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-teal-400" />
                        <span>
                          Barcha seriallar kiradi (ilovada hozir{" "}
                          <b className="text-gray-200">{plan.seriesCount} ta</b>)
                        </span>
                      </p>
                    ) : empty ? (
                      <p className="flex items-start gap-1.5 text-xs text-yellow-400 mb-2">
                        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                        <span>Tarifga bitta ham serial tanlanmagan.</span>
                      </p>
                    ) : (
                      <p className="flex items-start gap-1.5 text-xs text-gray-400 mb-2">
                        <Film className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-indigo-400" />
                        <span>
                          <b className="text-gray-200">{(plan.seriesIds || []).length} ta serial</b>:{" "}
                          {titles.join(", ")}
                        </span>
                      </p>
                    )}
                    <div className="flex flex-wrap gap-3 items-center">
                      <div className="flex items-center gap-1.5 text-sm">
                        <span className="text-gray-500">1 oy:</span>
                        <span className="text-indigo-300 font-semibold">{formatPrice(plan.monthlyPrice)}</span>
                      </div>
                      <div className="w-px h-4 bg-gray-700 hidden sm:block" />
                      <div className="flex items-center gap-1.5 text-sm">
                        <span className="text-gray-500">3 oy:</span>
                        <span className="text-indigo-300 font-semibold">{formatPrice(plan.quarterlyPrice)}</span>
                      </div>
                      <div className="w-px h-4 bg-gray-700 hidden sm:block" />
                      <div className="flex items-center gap-1.5 text-sm text-gray-400">
                        <Users className="w-4 h-4" />
                        {plan.activeSubscribers ?? 0} ta faol obunachi
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => handleToggleActive(plan)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-medium transition"
                      title={plan.active ? "Sotuvdan olish" : "Sotuvga chiqarish"}
                    >
                      {plan.active ? (
                        <ToggleRight className="w-4 h-4 text-green-400" />
                      ) : (
                        <ToggleLeft className="w-4 h-4 text-gray-400" />
                      )}
                      {plan.active ? "O'chirib qo'yish" : "Yoqish"}
                    </button>
                    <button
                      onClick={() => openEdit(plan)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm font-medium transition"
                    >
                      <Pencil className="w-4 h-4" />
                      Tahrirlash
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(plan.id)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-red-600/20 hover:bg-red-600 border border-red-700 hover:border-transparent text-red-400 hover:text-white rounded-lg text-sm font-medium transition"
                    >
                      <Trash2 className="w-4 h-4" />
                      O'chirish
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirm Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[#1c1e2c] border border-gray-700 rounded-2xl p-6 max-w-sm w-full shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-2 text-center">Tarifni o'chirmoqchimisiz?</h3>
            <p className="text-gray-400 text-sm text-center mb-6">
              Bu amalni qaytarib bo'lmaydi. Tarifni sotib olganlar bo'lsa, uni o'chirib bo'lmaydi — o'rniga
              "O'chirib qo'yish" tugmasidan foydalaning.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 bg-gray-700 hover:bg-gray-600 text-white py-2 rounded-lg font-medium transition"
              >
                Bekor qilish
              </button>
              <button
                onClick={() => handleDelete(confirmDeleteId)}
                disabled={deletingId === confirmDeleteId}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg font-medium transition flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {deletingId === confirmDeleteId ? <Loader2 className="w-4 h-4 animate-spin" /> : "Ha, o'chir"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubscriptionPlans;
