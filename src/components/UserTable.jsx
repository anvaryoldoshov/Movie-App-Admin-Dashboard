import React, { useState, useEffect, useMemo } from "react";
import {
  getUsersPage,
  getAllSeries,
  getAllUsersWithAccess,
  updateUser,
  updateUserAccess,
  makeAdmin,
  getSubscriptionPlans
} from "../services/api";
import ConfirmDialog from "./ConfirmDialog";
import UserWalletModal, { formatSom } from "./UserWalletModal";

const PAGE_SIZE = 50;

const UsersTable = () => {
  const [users, setUsers] = useState([]);
  const [filteredUsers, setFilteredUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState("");
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ username: "", email: "" });
  const [seriesList, setSeriesList] = useState([]);
  const [modalSearchTerm, setModalSearchTerm] = useState("");
  const [userAccessMap, setUserAccessMap] = useState({});
  const [selectedSeries, setSelectedSeries] = useState(new Set());
  const [seriesAccessDays, setSeriesAccessDays] = useState({});
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, user: null, action: null });
  const [initialAccess, setInitialAccess] = useState(new Set());
  const [paymentInfo, setPaymentInfo] = useState({});
  const [allPlans, setAllPlans] = useState([]);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [walletUser, setWalletUser] = useState(null);
  const seriesById = useMemo(() => new Map(seriesList.map((s) => [s.id, s])), [seriesList]);

  const isTelegramEmail = (email) => (email || '').endsWith('@telegram.tarixiykinolar.uz');

  const formatDate = (iso) => (iso ? String(iso).split('-').reverse().join('.') : '');

  const subscriptionStatus = (user) => {
    if (!user || !user.subscription) return 'none';
    if (!user.subscriptionEndDate) return 'active';
    const [y, m, d] = String(user.subscriptionEndDate).split('-').map(Number);
    const end = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return end < today ? 'expired' : 'active';
  };

  const replaceUser = (updated) => {
    const apply = (list) => list.map(u => (u.id === updated.id ? { ...u, ...updated } : u));
    setUsers(prev => apply(prev));
    setFilteredUsers(prev => apply(prev));
    setEditingUser(prev => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
  };


  useEffect(() => {
    const fetchData = async () => {
      try {
        const [seriesData, accessDataRaw, plans] = await Promise.all([
          getAllSeries(),
          getAllUsersWithAccess(),
          getSubscriptionPlans().catch(() => []),
        ]);
        setSeriesList(seriesData);

        const accessMap = {};
        Object.keys(accessDataRaw).forEach((userId) => {
          accessMap[userId] = new Set(accessDataRaw[userId].map((s) => s.id));
        });
        setUserAccessMap(accessMap);
        setAllPlans(Array.isArray(plans) ? plans : []);
      } catch (e) {
        setError("Ma'lumotlarni olishda xatolik: " + e);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingUsers(true);
      try {
        const data = await getUsersPage({ page, size: PAGE_SIZE, search: searchTerm.trim() });
        if (cancelled) return;
        setUsers(data.content);
        setFilteredUsers(data.content);
        setTotalPages(data.totalPages);
        setTotalElements(data.totalElements);
      } catch (e) {
        if (!cancelled) setError("Foydalanuvchilarni olishda xatolik: " + e);
      } finally {
        if (!cancelled) setLoadingUsers(false);
      }
    }, searchTerm ? 400 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [page, searchTerm]);

  const handleSearch = (e) => {
    setSearchTerm(e.target.value);
    setPage(0);
  };

  const handleEditClick = (user) => {
    setEditingUser(user);
    setEditForm({
      username: user.username || "",
      email: user.email || "",
    });
    setError("");

    const accessSet = userAccessMap[user.id] || new Set();
    const initialDays = {};
    seriesList.forEach(s => {
      initialDays[s.id] = 0;
    });
    setSeriesAccessDays(initialDays);
    setSelectedSeries(accessSet);
    setInitialAccess(new Set(accessSet));
    setPaymentInfo({});
    setModalSearchTerm("");
  };

  // Yangi berilayotgan serial standart "To'lov qildi", oldindan bor kirish esa "To'lovsiz" (qayta saqlashda yangi to'lov yozilmaydi)
  const getPayType = (seriesId) =>
    paymentInfo[seriesId]?.type || (initialAccess.has(seriesId) ? 'free' : 'paid');

  const setPayType = (seriesId, type) => {
    setPaymentInfo(prev => ({ ...prev, [seriesId]: { ...prev[seriesId], type } }));
  };

  const setPayAmount = (seriesId, amount) => {
    const clean = amount.replace(/\D/g, '');
    setPaymentInfo(prev => ({
      ...prev,
      [seriesId]: { type: getPayType(seriesId), ...prev[seriesId], amount: clean, edited: true },
    }));
  };

  // Muddat o'zgarsa summa yana avtomatik narxga qaytadi
  const resetPayAmount = (seriesId) => {
    setPaymentInfo(prev => (prev[seriesId]?.edited
      ? { ...prev, [seriesId]: { ...prev[seriesId], amount: '', edited: false } }
      : prev));
  };

  const hasOwnPrice = (series) => series.monthlyPrice != null || series.quarterlyPrice != null;

  // Serialning o'z narxi bo'lmasa, u kiradigan birinchi faol tarif narxi olinadi
  const planFor = (series) =>
    allPlans.find(p => p.active && (p.allSeries || (p.seriesIds || []).includes(series.id))) || null;

  // Narx serialning o'zidan, bo'lmasa u kiradigan tarifdan olinadi (3 oylik narx bo'lsa 90+ kunga u, aks holda oylik narx × oylar soni)
  const defaultPrice = (series, days) => {
    const source = hasOwnPrice(series) ? series : planFor(series);
    if (!source) return 0;
    if (days >= 90 && source.quarterlyPrice) return source.quarterlyPrice;
    return (source.monthlyPrice || 0) * Math.max(1, Math.ceil(days / 30));
  };

  // Faqat serialda (yoki obuna tarifida) bor muddatlar ko'rsatiladi
  const tariffOptions = (series) => {
    const source = hasOwnPrice(series) ? series : planFor(series);
    const prefix = hasOwnPrice(series) ? '' : 'Tarif ';
    const options = [];
    if (source?.monthlyPrice) options.push({ days: 30, label: `${prefix}1 oy`, price: source.monthlyPrice });
    if (source?.quarterlyPrice) options.push({ days: 90, label: `${prefix}3 oy`, price: source.quarterlyPrice });
    return options.length ? options : [{ days: 30, label: '1 oy', price: 0 }];
  };

  const getPayAmount = (series) => {
    const info = paymentInfo[series.id];
    if (info?.edited) return info.amount || '';
    const price = defaultPrice(series, seriesAccessDays[series.id] || 0);
    return price ? String(price) : '';
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setEditForm(prev => ({ ...prev, [name]: value }));
  };
  
  // METOD: Alohida serial tugmalari uchun
  const handleIndividualSeriesDaysButton = (seriesId, days) => {
    const validDays = days;
    resetPayAmount(seriesId);
    
    setSeriesAccessDays(prev => ({
      ...prev,
      [seriesId]: validDays,
    }));
    
    // Tugma bosilganda serialni avtomatik tanlash
    setSelectedSeries(prev => {
        const updated = new Set(prev);
        if (validDays > 0) {
            updated.add(seriesId);
        } else {
            updated.delete(seriesId);
        }
        return updated;
    });
  };

  const MAX_CUSTOM_DAYS = 3650;

  const todayLocal = () => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  };

  const toIsoDate = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const endDateFor = (days) => {
    const d = todayLocal();
    d.setDate(d.getDate() + days);
    return toIsoDate(d);
  };

  const setCustomDays = (seriesId, days) => {
    if (days > 0) {
      handleIndividualSeriesDaysButton(seriesId, days);
      return;
    }
    resetPayAmount(seriesId);
    setSeriesAccessDays(prev => ({ ...prev, [seriesId]: 0 }));
    if (!initialAccess.has(seriesId)) {
      setSelectedSeries(prev => {
        const updated = new Set(prev);
        updated.delete(seriesId);
        return updated;
      });
    }
  };

  const handleCustomDays = (seriesId, raw) => {
    const clean = String(raw).replace(/\D/g, '');
    const days = clean === '' ? 0 : Math.min(parseInt(clean, 10), MAX_CUSTOM_DAYS);
    setCustomDays(seriesId, days);
  };

  const handleCustomEndDate = (seriesId, value) => {
    if (!value) {
      setCustomDays(seriesId, 0);
      return;
    }
    const [y, m, d] = value.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    const days = Math.round((target - todayLocal()) / 86400000);
    setCustomDays(seriesId, Math.max(0, Math.min(days, MAX_CUSTOM_DAYS)));
  };

  const handleSeriesToggle = (seriesId) => {
    resetPayAmount(seriesId);
    setSelectedSeries(prev => {
      const updated = new Set(prev);
      if (updated.has(seriesId)) {
          updated.delete(seriesId);
          setSeriesAccessDays(d => ({...d, [seriesId]: 0})); 
      }
      else {
          updated.add(seriesId);
          const series = seriesList.find(sr => sr.id === seriesId);
          const firstDays = series ? tariffOptions(series)[0].days : 30;
          setSeriesAccessDays(d => ({...d, [seriesId]: firstDays}));
      }
      return updated;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!editForm.email.trim()) {
      setError("Email kiritilishi shart.");
      return;
    }

    setSaving(true);
    try {
      const updatedUser = await updateUser(editingUser.id, {
        username: editForm.username.trim() || null,
        email: editForm.email.trim(),
      });
      const updatedUsers = users.map(u => u.id === updatedUser.id ? { ...u, ...updatedUser } : u);
      setUsers(updatedUsers);
      setFilteredUsers(updatedUsers);

      const seriesAccessMap = {};
      const manualPayments = {};
      Array.from(selectedSeries).forEach(seriesId => {
        const days = seriesAccessDays[seriesId] || 0;
        // 0 kun — bor kirishning muddati o'zgarmaydi (backend uni o'chirmaydi ham, yangilamaydi ham)
        if (days <= 0 && initialAccess.has(seriesId)) {
          seriesAccessMap[seriesId] = 0;
        } else if (days > 0) {
          seriesAccessMap[seriesId] = days;
          if (getPayType(seriesId) === 'paid') {
            const series = seriesList.find(sr => sr.id === seriesId);
            const amount = parseInt(series ? getPayAmount(series) : paymentInfo[seriesId]?.amount, 10);
            manualPayments[seriesId] = amount > 0 ? amount : null;
          }
        }
      });

      await updateUserAccess(updatedUser.id, { seriesAccessMap, manualPayments });

      setUserAccessMap(prev => ({
        ...prev,
        [updatedUser.id]: new Set(selectedSeries)
      }));

      setEditingUser(null);
      setEditForm({ username: "", email: "" });
      setSelectedSeries(new Set());
      setSeriesAccessDays({});
      setPaymentInfo({});
      setError("");
    } catch (err) {
      setError("Foydalanuvchini yangilashda xatolik: " + (err?.response?.data?.message || err?.message || err));
    } finally {
      setSaving(false);
    }
  };

  const handleCloseModal = () => {
    setEditingUser(null);
    setEditForm({ username: "", email: "" });
    setModalSearchTerm("");
    setSelectedSeries(new Set());
    setSeriesAccessDays({});
    setPaymentInfo({});
    setError("");
  };
  
  const openConfirm = (action, user, e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    setConfirmDialog({ isOpen: true, user, action });
  };

  const closeConfirm = () => setConfirmDialog({ isOpen: false, user: null, action: null });

  const grantAllSeries30Days = async (user) => {
    try {
      const seriesAccessMap = {};
      const existing = userAccessMap[user.id] || new Set();
      seriesList.forEach(s => { seriesAccessMap[s.id] = existing.has(s.id) ? 0 : 30; });
      await updateUserAccess(user.id, { seriesAccessMap });
      setUserAccessMap(prev => ({ ...prev, [user.id]: new Set(seriesList.map(s => s.id)) }));
      setError("");
    } catch (err) {
      setError("Barcha seriallarga kirish ochishda xatolik: " + (err?.message || err));
    }
  };

  const closeAllIndividualSeries = async (user) => {
    try {
      await updateUserAccess(user.id, { seriesAccessMap: {} });
      setUserAccessMap(prev => ({ ...prev, [user.id]: new Set() }));
      if (editingUser && editingUser.id === user.id) {
        setSelectedSeries(new Set());
        setInitialAccess(new Set());
      }
      setError("");
    } catch (err) {
      setError("Alohida seriallarni yopishda xatolik: " + (err?.message || err));
    }
  };

  const revokePlan = async (user) => {
    const plan = user._plan;
    try {
      const remaining = (user.plans || []).filter(p => p.planId !== plan.planId);
      const planAccessMap = {};
      // null — backend bu tarif obunasini o'zgarishsiz qoldiradi (sanasi qayta hisoblanmaydi)
      remaining.forEach(p => { planAccessMap[p.planId] = null; });
      const seriesAccessMap = {};
      (userAccessMap[user.id] || new Set()).forEach(id => { seriesAccessMap[id] = 0; });
      await updateUserAccess(user.id, { planAccessMap, seriesAccessMap });
      replaceUser({ id: user.id, plans: remaining, subscription: remaining.length > 0 });
      setError("");
    } catch (err) {
      setError("Tarif obunasini bekor qilishda xatolik: " + (err?.message || err));
    }
  };

  const revokeGeneralSubscription = async (user) => {
    try {
      const seriesAccessMap = {};
      (userAccessMap[user.id] || new Set()).forEach(id => { seriesAccessMap[id] = 0; });
      await updateUserAccess(user.id, { subscription: false, seriesAccessMap });
      replaceUser({ id: user.id, plans: [], subscription: false, subscriptionStartDate: null, subscriptionEndDate: null });
      setError("");
    } catch (err) {
      setError("Tariflarni bekor qilishda xatolik: " + (err?.message || err));
    }
  };

  const makeUserAdmin = async (user) => {
    try {
      await makeAdmin(user.id);
      replaceUser({ id: user.id, role: 'ADMIN' });
      setError("");
    } catch (err) {
      setError("Admin qilishda xatolik: " + (err?.message || err));
    }
  };

  const CONFIRM_ACTIONS = {
    grantAll: {
      type: 'default',
      title: "Barcha seriallarga 30 kun ochish",
      message: (u) => `${u?.username || 'Foydalanuvchi'} uchun kirishi yo'q barcha seriallarga bugundan 30 kunlik alohida kirish ochiladi. Bu tarif obunasi emas va to'lov sifatida yozilmaydi.`,
      confirmText: "Ha, ochish",
      run: grantAllSeries30Days,
    },
    closeIndividual: {
      type: 'danger',
      title: "Alohida seriallarni yopish",
      message: (u) => `${u?.username || 'Foydalanuvchi'}ning alohida ochilgan barcha serial kirishlari o'chiriladi (${(userAccessMap[u?.id] || new Set()).size} ta). Tarif obunalariga tegilmaydi.`,
      confirmText: "Ha, yopish",
      run: closeAllIndividualSeries,
    },
    revokeSubscription: {
      type: 'danger',
      title: "Barcha tariflarni bekor qilish",
      message: (u) => `${u?.username || 'Foydalanuvchi'}ning barcha tarif obunalari (${(u?.plans || []).map(p => p.name).join(', ') || 'umumiy obuna'}) darhol bekor qilinadi. Alohida ochilgan seriallar saqlanib qoladi.`,
      confirmText: "Ha, bekor qilish",
      run: revokeGeneralSubscription,
    },
    revokePlan: {
      type: 'danger',
      title: "Tarif obunasini bekor qilish",
      message: (u) => `${u?.username || 'Foydalanuvchi'}ning "${u?._plan?.name}" tarifi${u?._plan?.endDate ? ` (${formatDate(u._plan.endDate)} gacha)` : ''} darhol bekor qilinadi. Boshqa tariflar va alohida seriallar saqlanib qoladi.`,
      confirmText: "Ha, bekor qilish",
      run: revokePlan,
    },
    makeAdmin: {
      type: 'warning',
      title: "Admin huquqi berish",
      message: (u) => `${u?.username || 'Foydalanuvchi'} foydalanuvchisini admin qilmoqchimisiz? Bu amalni keyinchalik o'zgartirish mumkin.`,
      confirmText: "Ha, admin qilish",
      run: makeUserAdmin,
    },
  };

  const activeConfirm = confirmDialog.action ? CONFIRM_ACTIONS[confirmDialog.action] : null;

  const runConfirm = async () => {
    const { user, action } = confirmDialog;
    closeConfirm();
    if (user && CONFIRM_ACTIONS[action]) await CONFIRM_ACTIONS[action].run(user);
  };

  const SubscriptionBadge = ({ user }) => {
    if (Array.isArray(user?.plans)) {
      if (user.plans.length === 0) return null;
      return (
        <div className="flex flex-wrap gap-1">
          {user.plans.map(p => (
            <span key={p.planId} className="px-2 py-1 text-xs rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40 font-medium">
              ⭐ {p.name}{p.endDate ? ` · ${formatDate(p.endDate)} gacha` : ''}
            </span>
          ))}
        </div>
      );
    }
    const status = subscriptionStatus(user);
    if (status === 'active') {
      return (
        <span className="px-2 py-1 text-xs rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40 font-medium">
          ⭐ Umumiy obuna{user.subscriptionEndDate ? ` · ${formatDate(user.subscriptionEndDate)} gacha` : ''}
        </span>
      );
    }
    if (status === 'expired') {
      return (
        <span className="px-2 py-1 text-xs rounded-full bg-gray-500/20 text-gray-400 border border-gray-600 font-medium">
          Umumiy obuna tugagan · {formatDate(user.subscriptionEndDate)}
        </span>
      );
    }
    return null;
  };

  const filteredSeries = seriesList.filter(s =>
    s.title.toLowerCase().includes(modalSearchTerm.toLowerCase())
  );

  // Alohida Serial tugmasi komponenti
  const IndividualAccessButton = ({ seriesId, days, label }) => {
    const currentDays = seriesAccessDays[seriesId] || 0;
    const isSelected = selectedSeries.has(seriesId);
    
    return (
        <button
            type="button"
            onClick={() => handleIndividualSeriesDaysButton(seriesId, days)}
            className={`px-3 py-1.5 rounded-lg text-xs transition duration-200 flex-1 min-w-[120px]
            ${currentDays === days && isSelected
              ? 'bg-purple-600 text-white shadow-lg border-purple-400' 
              : 'bg-[#0f111a] text-gray-400 hover:bg-[#2a2c3e] border border-gray-600'
            }
            `}
        >
            {label}
        </button>
    );
  };
  
  return (
    <div className="min-h-screen bg-[#0f111a] p-4 sm:p-6 lg:p-8 lg:ml-64 flex justify-center">
      <ConfirmDialog
        isOpen={confirmDialog.isOpen && !!activeConfirm}
        type={activeConfirm?.type}
        title={activeConfirm?.title}
        message={activeConfirm?.message(confirmDialog.user)}
        confirmText={activeConfirm?.confirmText}
        onConfirm={runConfirm}
        onCancel={closeConfirm}
      />
      <div className="max-w-7xl w-full">
        <h1 className="text-3xl font-bold text-white mb-6 sm:mb-8 text-center tracking-tight">
          Foydalanuvchilar Ro‘yxati 🎬
        </h1>
        {error && <p className="text-red-400 bg-red-500/10 p-3 rounded-lg mb-6 text-center animate-pulse shadow-xl border border-red-400">{error}</p>}

        {/* Qidiruv */}
        <input
          type="text"
          placeholder="ID, username, email yoki Telegram ID bo‘yicha qidirish..."
          value={searchTerm}
          onChange={handleSearch}
          className="w-full p-3 bg-[#1c1e2c] border border-gray-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition duration-200 mb-6 shadow-xl"
        />

        {/* Jadval */}
        <div className="bg-[#1c1e2c] rounded-xl shadow-2xl overflow-x-auto">
          <table className="min-w-full text-left text-white divide-y divide-gray-700">
            <thead>
              <tr className="bg-[#2a2c3e]">
                <th className="p-3 text-xs sm:text-sm font-medium text-gray-300">ID</th>
                <th className="p-3 text-xs sm:text-sm font-medium text-gray-300">Username</th>
                <th className="p-3 text-xs sm:text-sm font-medium text-gray-300 hidden md:table-cell">Email</th>
                <th className="p-3 text-xs sm:text-sm font-medium text-gray-300">Telegram</th>
                <th className="p-3 text-xs sm:text-sm font-medium text-gray-300 hidden md:table-cell">Role</th>
                <th className="p-3 text-xs sm:text-sm font-medium text-gray-300">Kirish huquqlari va amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {filteredUsers.map(user => (
                <tr
                  key={user.id}
                  className="hover:bg-[#2a2c3e] transition duration-200 cursor-pointer"
                  onClick={() => handleEditClick(user)}
                >
                  <td className="p-3 text-xs sm:text-sm text-gray-400">{user.id}</td>
                  <td className="p-3 text-xs sm:text-sm font-medium">{user.username || <span className="text-gray-500 italic">Ismsiz</span>}</td>
                  <td className="p-3 text-xs sm:text-sm hidden md:table-cell text-gray-300">
                    {isTelegramEmail(user.email) ? <span className="text-gray-500 italic">—</span> : user.email}
                  </td>
                  <td className="p-3 text-xs sm:text-sm text-gray-300">
                    {user.telegramChatId ? (
                      <div className="flex flex-col">
                        <span className="font-mono">{user.telegramChatId}</span>
                        {user.telegramUsername && (
                          <span className="text-sky-400 text-xs">@{user.telegramUsername}</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-gray-500 italic">—</span>
                    )}
                  </td>
                  <td className="p-3 text-xs sm:text-sm hidden md:table-cell">
                    {user.role === "ADMIN"
                      ? <span className="px-2 py-0.5 rounded-full bg-yellow-500/20 text-yellow-400 text-xs font-semibold">Admin</span>
                      : <span className="px-2 py-0.5 rounded-full bg-gray-500/20 text-gray-400 text-xs font-semibold">User</span>
                    }
                  </td>
                  <td className="p-3 text-sm flex flex-col gap-2">
                    <SubscriptionBadge user={user} />
                    {user.walletBalance > 0 && (
                      <span className="self-start px-2 py-1 text-xs rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-medium">
                        💰 Balans: {formatSom(user.walletBalance)}
                      </span>
                    )}

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[11px] text-gray-400 mr-1">Alohida seriallar:</span>
                      {userAccessMap[user.id] && userAccessMap[user.id].size > 0 ? (
                        Array.from(userAccessMap[user.id]).slice(0, 3).map((sid) => {
                          const s = seriesById.get(sid);
                          return (
                            <span
                              key={sid}
                              className="px-2 py-1 text-xs rounded-full bg-blue-600/50 text-white font-medium"
                              title="Alohida serial kirishi"
                            >
                              {s ? s.title : `ID:${sid}`}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-gray-500 italic text-xs">yo'q</span>
                      )}
                      {userAccessMap[user.id] && userAccessMap[user.id].size > 3 && (
                          <span className="px-2 py-1 text-xs rounded-full bg-blue-600/30 text-white">
                            +{userAccessMap[user.id].size - 3}
                          </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 mt-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleEditClick(user); }}
                        className="px-2 py-1 text-xs rounded bg-blue-600 hover:bg-blue-700 text-white transition duration-200 shadow-sm"
                      >
                        ✏️ Tahrirlash va seriallar
                      </button>

                      <button
                        onClick={(e) => { e.stopPropagation(); setWalletUser(user); }}
                        className="px-2 py-1 text-xs rounded bg-amber-600 hover:bg-amber-700 text-white transition duration-200 shadow-sm"
                      >
                        💰 Balans
                      </button>

                      <button
                        onClick={(e) => openConfirm('grantAll', user, e)}
                        className="px-2 py-1 text-xs rounded bg-green-600 hover:bg-green-700 text-white transition duration-200 shadow-sm"
                      >
                        ➕ Barcha seriallarga 30 kun
                      </button>

                      {userAccessMap[user.id] && userAccessMap[user.id].size > 0 && (
                        <button
                          onClick={(e) => openConfirm('closeIndividual', user, e)}
                          className="px-2 py-1 text-xs rounded bg-orange-600 hover:bg-orange-700 text-white transition duration-200 shadow-sm"
                        >
                          ✖ Alohida seriallarni yopish
                        </button>
                      )}

                      {subscriptionStatus(user) !== 'none' && (
                        <button
                          onClick={(e) => openConfirm('revokeSubscription', user, e)}
                          className="px-2 py-1 text-xs rounded bg-red-600 hover:bg-red-700 text-white transition duration-200 shadow-sm"
                        >
                          ⛔ Tariflarni bekor qilish
                        </button>
                      )}

                      {user.role !== "ADMIN" && (
                        <button
                          onClick={(e) => openConfirm('makeAdmin', user, e)}
                          className="px-2 py-1 text-xs rounded bg-yellow-600 hover:bg-yellow-700 text-white transition duration-200 shadow-sm"
                        >
                          👑 Admin qilish
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between mt-4 text-sm text-gray-300">
          <span>
            {loadingUsers ? "Yuklanmoqda..." : `Jami: ${totalElements}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(p - 1, 0))}
              disabled={page === 0 || loadingUsers}
              className="px-3 py-1.5 bg-[#2a2c3e] rounded-lg disabled:opacity-40"
            >
              ‹ Oldingi
            </button>
            <span>{totalPages === 0 ? 0 : page + 1} / {totalPages}</span>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={page + 1 >= totalPages || loadingUsers}
              className="px-3 py-1.5 bg-[#2a2c3e] rounded-lg disabled:opacity-40"
            >
              Keyingi ›
            </button>
          </div>
        </div>

        {walletUser && (
          <UserWalletModal
            user={walletUser}
            onClose={() => setWalletUser(null)}
            onBalanceChange={(b) => replaceUser({ id: walletUser.id, walletBalance: b })}
          />
        )}

        {/* Modal */}
        {editingUser && (
          // Responsive: Kichik ekranlarda to'liq kenglik/balandlik, katta ekranlarda max-width
          <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4 sm:p-8 overflow-y-auto">
            <div className="w-full max-w-lg bg-[#1c1e2c] p-6 rounded-xl shadow-2xl text-white my-8 border border-gray-700">
              <h2 className="text-2xl font-bold mb-5 text-center tracking-tight text-blue-400">Foydalanuvchini Tahrirlash</h2>
              {error && <p className="text-red-400 bg-red-500/10 p-3 rounded-lg mb-4 text-center text-sm border border-red-400">{error}</p>}
              {editingUser.telegramChatId && (
                <div className="mb-4 p-3 rounded-lg bg-sky-500/10 border border-sky-500/40 text-sm flex items-center justify-between gap-2">
                  <span className="text-gray-300">Telegram ID</span>
                  <span className="font-mono text-sky-300">
                    {editingUser.telegramChatId}
                    {editingUser.telegramUsername && <span className="ml-2 text-sky-400">@{editingUser.telegramUsername}</span>}
                  </span>
                </div>
              )}
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wide">1. Profil ma'lumotlari</h3>
                <input
                  type="text"
                  name="username"
                  value={editForm.username}
                  onChange={handleInputChange}
                  className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-inner"
                  placeholder="Username"
                />
                <input
                  type="email"
                  name="email"
                  value={editForm.email}
                  onChange={handleInputChange}
                  className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-inner"
                  placeholder="Email"
                />
                
                <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wide pt-2">2. Tarif obunalari</h3>
                <div className="p-3 rounded-lg border border-gray-700 bg-[#0f111a] flex flex-wrap items-center justify-between gap-2 text-sm">
                  {Array.isArray(editingUser?.plans) ? (
                    editingUser.plans.length === 0 ? (
                      <span className="text-gray-400">Faol tarif yo'q. Tarif faqat ilovada to'lov orqali olinadi.</span>
                    ) : (
                      <div className="w-full space-y-2">
                        {editingUser.plans.map(p => (
                          <div key={p.planId} className="flex flex-wrap items-center justify-between gap-2">
                            <span className="px-2 py-1 text-xs rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40 font-medium">
                              ⭐ {p.name}{p.endDate ? ` · ${formatDate(p.endDate)} gacha` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => openConfirm('revokePlan', { ...editingUser, _plan: p }, e)}
                              className="px-3 py-1.5 text-xs rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium transition duration-200"
                            >
                              ⛔ Bekor qilish
                            </button>
                          </div>
                        ))}
                      </div>
                    )
                  ) : subscriptionStatus(editingUser) === 'none' ? (
                    <span className="text-gray-400">Faol tarif yo'q. Tarif faqat ilovada to'lov orqali olinadi.</span>
                  ) : (
                    <>
                      <SubscriptionBadge user={editingUser} />
                      <button
                        type="button"
                        onClick={(e) => openConfirm('revokeSubscription', editingUser, e)}
                        className="px-3 py-1.5 text-xs rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium transition duration-200"
                      >
                        ⛔ Tariflarni bekor qilish
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wide">3. Alohida serial kirishlari</h3>
                  {initialAccess.size > 0 && (
                    <button
                      type="button"
                      onClick={(e) => openConfirm('closeIndividual', editingUser, e)}
                      className="px-2 py-1 text-xs rounded bg-orange-600 hover:bg-orange-700 text-white transition duration-200"
                    >
                      ✖ Hammasini yopish
                    </button>
                  )}
                </div>
                <p className="text-sm text-gray-400 italic bg-[#1c1e2c] p-3 rounded-lg border border-gray-700">
                  Seriallarni tanlang va har biri uchun kirish kunini belgilang. Odam kartaga pul tashlagan bo'lsa "To'lov qildi"ni tanlab, summani kiriting — statistikaga tushadi.
                </p>

                {/* Serial qidirish inputi */}
                <input
                  type="text"
                  placeholder="Serial qidirish..."
                  value={modalSearchTerm}
                  onChange={(e) => setModalSearchTerm(e.target.value)}
                  className="w-full p-3 bg-[#0f111a] border border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 shadow-inner"
                />
                
                {/* 2. Serial tanlash ro'yxati (Individual Access) */}
                <div className="max-h-60 overflow-y-auto border border-gray-600 rounded-lg p-2 bg-[#2a2c3e] shadow-inner">
                  {filteredSeries.length > 0 ? (
                    filteredSeries.map(s => (
                      <div 
                        key={s.id} 
                        className="p-3 border-b border-gray-700 last:border-none flex flex-col space-y-3 transition duration-150 hover:bg-[#3b3d52] rounded-md"
                      >
                        {/* Checkbox va Title */}
                        <div className="flex items-center justify-between">
                            <div className="flex items-center w-full">
                                <input
                                    type="checkbox"
                                    checked={selectedSeries.has(s.id)}
                                    onChange={() => handleSeriesToggle(s.id)}
                                    className="mr-3 h-5 w-5 text-blue-600 rounded border-gray-600 bg-[#0f111a] focus:ring-blue-500"
                                />
                                <span className="text-white font-medium text-base">
                                    {s.title}
                                </span>
                                {s.subscriptionBased ? (
                                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/40 whitespace-nowrap">⭐ Tarifda</span>
                                ) : (s.monthlyPrice != null || s.quarterlyPrice != null) ? (
                                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/40 whitespace-nowrap">💰 Alohida</span>
                                ) : null}
                            </div>
                        </div>

                        {/* Kun tanlash tugmalari va input */}
                        {(
                            <div className="flex flex-col space-y-2 pl-8">
                                <div className="flex flex-wrap gap-2">
                                    {tariffOptions(s).map(t => (
                                        <IndividualAccessButton
                                            key={t.days}
                                            seriesId={s.id}
                                            days={t.days}
                                            label={t.price ? `${t.label} · ${Number(t.price).toLocaleString('ru-RU')} so'm` : t.label}
                                        />
                                    ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                                    <span className="whitespace-nowrap">Boshqa muddat:</span>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={selectedSeries.has(s.id) && (seriesAccessDays[s.id] || 0) > 0 ? seriesAccessDays[s.id] : ''}
                                        onChange={(e) => handleCustomDays(s.id, e.target.value)}
                                        placeholder="kun"
                                        className="w-20 p-1.5 bg-[#0f111a] border border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 text-right text-white"
                                    />
                                    <span>kun yoki</span>
                                    <input
                                        type="date"
                                        min={endDateFor(1)}
                                        max={endDateFor(MAX_CUSTOM_DAYS)}
                                        value={selectedSeries.has(s.id) && (seriesAccessDays[s.id] || 0) > 0 ? endDateFor(seriesAccessDays[s.id]) : ''}
                                        onChange={(e) => handleCustomEndDate(s.id, e.target.value)}
                                        className="p-1.5 bg-[#0f111a] border border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 text-white [color-scheme:dark]"
                                    />
                                    <span>gacha</span>
                                </div>
                                {selectedSeries.has(s.id) && (seriesAccessDays[s.id] || 0) > 0 && (
                                    <p className="text-[11px] text-purple-300/80">
                                        Kirish bugundan {seriesAccessDays[s.id]} kun, {endDateFor(seriesAccessDays[s.id]).split('-').reverse().join('.')} gacha beriladi.
                                    </p>
                                )}
                                {selectedSeries.has(s.id) && initialAccess.has(s.id) && !(seriesAccessDays[s.id] > 0) && (
                                    <p className="text-[11px] text-green-400/80">✓ Joriy muddat o'zgarmaydi. Uzaytirish uchun muddatni tanlang.</p>
                                )}
                                {tariffOptions(s).every(t => !t.price) && (
                                    <p className="text-[11px] text-yellow-500/80">Bu serialda tarif narxi kiritilmagan.</p>
                                )}

                                {selectedSeries.has(s.id) && (seriesAccessDays[s.id] || 0) > 0 && (
                                  <div className="flex flex-col gap-2 pt-2 border-t border-gray-700/70">
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setPayType(s.id, 'paid')}
                                        className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition duration-200 ${
                                          getPayType(s.id) === 'paid'
                                            ? 'bg-green-600 text-white border-green-400'
                                            : 'bg-[#0f111a] text-gray-400 border-gray-600 hover:bg-[#2a2c3e]'
                                        }`}
                                      >
                                        💳 To'lov qildi
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setPayType(s.id, 'free')}
                                        className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-medium border transition duration-200 ${
                                          getPayType(s.id) === 'free'
                                            ? 'bg-gray-500 text-white border-gray-300'
                                            : 'bg-[#0f111a] text-gray-400 border-gray-600 hover:bg-[#2a2c3e]'
                                        }`}
                                      >
                                        🎁 {initialAccess.has(s.id) ? "To'lovsiz" : 'Bepul / sovg\'a'}
                                      </button>
                                    </div>
                                    {getPayType(s.id) === 'paid' && (
                                      <div className="flex items-center space-x-2">
                                        <label className="text-xs text-gray-400 whitespace-nowrap w-1/3">Summa (so'm):</label>
                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          value={getPayAmount(s)}
                                          onChange={(e) => setPayAmount(s.id, e.target.value)}
                                          placeholder="Summani kiriting"
                                          className="w-2/3 p-1.5 bg-[#0f111a] border border-green-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 text-right text-sm font-semibold text-green-300"
                                        />
                                      </div>
                                    )}
                                    {getPayType(s.id) === 'paid' && (
                                      <p className="text-[11px] text-gray-500">
                                        Summa tanlangan muddatga qarab {hasOwnPrice(s) ? 'serial' : 'tarif'} narxidan avtomatik yoziladi, kerak bo'lsa o'zgartiring. Statistikaga "qo'lda to'lov" bo'lib tushadi.
                                      </p>
                                    )}
                                  </div>
                                )}
                            </div>
                        )}
                      </div>
                    ))
                  ) : <div className="text-gray-400 p-3 text-center">Hech qanday serial topilmadi 😞</div>}
                </div>

                <div className="flex justify-end space-x-3 pt-5">
                  <button type="button" onClick={handleCloseModal} className="bg-gray-600 hover:bg-gray-700 px-4 py-2 rounded-lg transition duration-200 shadow-lg font-medium">Bekor qilish</button>
                  <button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-wait px-4 py-2 rounded-lg transition duration-200 shadow-lg font-semibold">{saving ? "Saqlanmoqda..." : "Profil va seriallarni saqlash"}</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UsersTable;