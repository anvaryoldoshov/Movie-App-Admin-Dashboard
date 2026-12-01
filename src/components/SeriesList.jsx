import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  getAllSeries,
  getEpisodesBySeries,
  createEpisode,
  updateEpisode,
  deleteEpisode,
  updateSeries,
  deleteSeries,
  backfillEpisodeDurations,
  getGenres,
  reorderSeries,
  getNextVideoUrl,
  updateEpisodeSchedule,
} from "../services/api";
import PublishSchedule, { emptySchedule, scheduleFromEpisode, appendSchedule, validateSchedule, scheduleToIso, formatTashkent } from "./PublishSchedule";
import Episode from "./Episode";
import { Loader2, X, Plus, Edit3, Trash2, Image, Save, AlertTriangle, CheckCircle, Video, List, Zap, Minus, GripVertical, ArrowUp, ArrowDown, Gift, Clock } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';

// Rasm manzilini to'g'rilash uchun yordamchi funksiya
const getFullImageUrl = (imagePath) => {
    if (!imagePath) return '';
    if (/^https?:\/\//.test(imagePath)) return imagePath;
    const BASE_URL = process.env.REACT_APP_API_URL || 'https://api.tarixiykinolar.uz';
    return `${BASE_URL}${imagePath}`;
};

const SeriesList = () => {
  const [series, setSeries] = useState([]);
  const [expandedSeries, setExpandedSeries] = useState(null);
  const [episodes, setEpisodes] = useState({});
  const [editSeries, setEditSeries] = useState(null);
  const [editEpisode, setEditEpisode] = useState(null);
  const [formData, setFormData] = useState({
    title: "",
    episodeNumber: "",
    videoUrl: "",
    image: null,
    status: "",
    monthlyPrice: "",
    quarterlyPrice: "",
    genreIds: [],
    telegramFree: false,
    telegramFreeUrl: "",
    telegramFreeCount: "",
    bunnyCollectionId: "",
  });
  const [genres, setGenres] = useState([]);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [formErrors, setFormErrors] = useState({});
  const [imagePreview, setImagePreview] = useState(null);
  const [addEpisodeSeriesId, setAddEpisodeSeriesId] = useState(null);
  const [episodeSchedule, setEpisodeSchedule] = useState(emptySchedule());
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, type: 'danger', title: '', message: '', onConfirm: null });
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [accessFilter, setAccessFilter] = useState("all");
  const modalRef = useRef(null);
  // Video URL taklifi so'rovi javob berguncha admin boshqa serialga o'tib ketishi mumkin -
  // eski (stale) javob joriy ochiq serialning linkini ustidan yozib qo'ymasligi uchun kuzatiladi
  const suggestRequestSeriesIdRef = useRef(null);
  // Bunny'dan taklif so'ralayotgan payt (nom/raqam/link hali yozilmagan) UI'da
  // yuklanish belgisini ko'rsatish va formani vaqtincha bloklash uchun
  const [isSuggesting, setIsSuggesting] = useState(false);

  // --- LOGIKA: ORIGINAL KODDAN O'ZGARIShSIZ SAQLANGAN ---

  // Original useEffect (data fetch)
  useEffect(() => {
    const fetchSeries = async () => {
      try {
        setIsLoading(true);
        const data = await getAllSeries();
        setSeries(data);
      } catch (err) {
        setError("Failed to fetch series");
        console.error("Error fetching series:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchSeries();
  }, []);

  useEffect(() => {
    getGenres().then(setGenres).catch(() => setGenres([]));
  }, []);

  const toggleGenre = (id) => {
    setFormData((prev) => ({
      ...prev,
      genreIds: prev.genreIds.includes(id)
        ? prev.genreIds.filter((g) => g !== id)
        : [...prev.genreIds, id],
    }));
  };

  // Seriallarni qo'lda tortib (drag & drop) tartibini o'zgartirish
  const handleDragStart = (e, id) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = "move";
    try {
      e.dataTransfer.setData("text/plain", String(id));
    } catch (err) {
      // ba'zi brauzerlarda setData shart emas
    }
  };

  const handleDragOver = (e, id) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (draggedId !== null && id !== draggedId) {
      setDragOverId(id);
    }
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  // Yangi tartibni ekranda darhol ko'rsatib, keyin backendga saqlaydi; xatolik bo'lsa eski holatga qaytaradi
  const persistReorder = async (reordered, previousOrder) => {
    setSeries(reordered);
    try {
      await reorderSeries(reordered.map((s) => s.id));
      setError(null);
    } catch (err) {
      setSeries(previousOrder);
      setError(typeof err === "string" ? err : "Tartibni saqlab bo'lmadi.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleDrop = (e, targetId) => {
    e.preventDefault();
    const sourceId = draggedId;
    setDraggedId(null);
    setDragOverId(null);

    if (!sourceId || sourceId === targetId) return;

    const sourceIndex = series.findIndex((s) => s.id === sourceId);
    const targetIndex = series.findIndex((s) => s.id === targetId);
    if (sourceIndex === -1 || targetIndex === -1) return;

    const reordered = [...series];
    const [moved] = reordered.splice(sourceIndex, 1);
    reordered.splice(targetIndex, 0, moved);

    persistReorder(reordered, series);
  };

  // Bitta tugma bosish bilan serialni bir pog'ona yuqoriga/pastga ko'chirish
  const handleMoveSeries = (seriesId, direction) => {
    const index = series.findIndex((s) => s.id === seriesId);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= series.length) return;

    const reordered = [...series];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    persistReorder(reordered, series);
  };

  // Original useEffect (escape key)
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === "Escape" && !editSeries && !editEpisode && !addEpisodeSeriesId && expandedSeries) {
        setExpandedSeries(null);
        return;
      }
      if (e.key === "Escape" && (editSeries || editEpisode || addEpisodeSeriesId)) {
        setEditSeries(null);
        setEditEpisode(null);
        setAddEpisodeSeriesId(null);
        setFormData({
          title: "",
          episodeNumber: "",
          videoUrl: "",
          image: null,
          status: "",
          monthlyPrice: "",
          quarterlyPrice: "",
          genreIds: [],
          subscriptionBased: false,
        });
        setFormErrors({});
        setImagePreview(null);
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [editSeries, editEpisode, addEpisodeSeriesId, expandedSeries]);

  const expandedItem = series.find((item) => item.id === expandedSeries) || null;

  useEffect(() => {
    if (!expandedSeries) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [expandedSeries]);

  // Original fetchEpisodes
  const fetchEpisodes = async (seriesId) => {
    try {
      const data = await getEpisodesBySeries(seriesId);
      setEpisodes((prev) => ({ ...prev, [seriesId]: data }));
    } catch (err) {
      setError("Failed to fetch episodes");
      console.error("Error fetching episodes:", err);
    }
  };

  // Bunny'dan hali to'liq olinmagan davomiylik/hajm ma'lumotlarini qayta urinib to'ldiradi
  const handleBackfillDurations = async (seriesId) => {
    setIsBackfilling(true);
    try {
      const result = await backfillEpisodeDurations();
      setError(null);
      setSuccess(
        `Yangilandi: ${result.updated}, muvaffaqiyatsiz: ${result.failed} (jami: ${result.total})`
      );
      setTimeout(() => setSuccess(null), 4000);
      await fetchEpisodes(seriesId);
    } catch (err) {
      setError(typeof err === "string" ? err : "Ma'lumotlarni yangilab bo'lmadi.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setIsBackfilling(false);
    }
  };

  // Original handleSeriesClick
  const handleSeriesClick = (seriesId) => {
    if (expandedSeries === seriesId) {
      setExpandedSeries(null);
      setAddEpisodeSeriesId(null);
    } else {
      setExpandedSeries(seriesId);
      setAddEpisodeSeriesId(null);
      if (!episodes[seriesId]) {
        fetchEpisodes(seriesId);
      }
    }
  };

  // Original handleEditSeriesClick
  const handleEditSeriesClick = (series) => {
    setAddEpisodeSeriesId(null);
    setEditSeries(series);
    setFormData({
      title: series.title,
      status: series.status || '',
      image: null,
      monthlyPrice: series.monthlyPrice != null ? String(series.monthlyPrice) : "",
      quarterlyPrice: series.quarterlyPrice != null ? String(series.quarterlyPrice) : "",
      genreIds: (series.genres || []).map((g) => g.id),
      telegramFree: !!series.telegramFreeUrl,
      telegramFreeUrl: series.telegramFreeUrl || "",
      telegramFreeCount: series.telegramFreeCount != null ? String(series.telegramFreeCount) : "",
      bunnyCollectionId: series.bunnyCollectionId || "",
      subscriptionBased: series.subscriptionBased || false,
    });
    setImagePreview(getFullImageUrl(series.imagePath));
    setFormErrors({});
  };

  // Original handleEditEpisodeClick
  const handleEditEpisodeClick = (episode) => {
    setAddEpisodeSeriesId(null); 
    setEditEpisode(episode);
    setEpisodeSchedule(scheduleFromEpisode(episode));
    setFormData({
      title: episode.title,
      episodeNumber: episode.episodeNumber,
      videoUrl: episode.videoUrl,
      image: null,
    });
    setImagePreview(
      episode.imagePath ? getFullImageUrl(episode.imagePath) : null
    );
    setFormErrors({});
  };

  const closeConfirm = () => setConfirmDialog({ isOpen: false, type: 'danger', title: '', message: '', onConfirm: null });

  // Original handleDeleteSeries
  const handleDeleteSeries = (seriesId) => {
    setConfirmDialog({
      isOpen: true, type: 'danger',
      title: "Serialni o'chirish",
      message: "Haqiqatan ham ushbu serialni o'chirmoqchimisiz? Barcha epizodlar ham o'chib ketadi.",
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteSeries(seriesId);
          setSeries((prev) => prev.filter((s) => s.id !== seriesId));
          setEpisodes((prev) => {
            const updated = { ...prev };
            delete updated[seriesId];
            return updated;
          });
          setExpandedSeries(null);
          setError(null);
          setSuccess("Series deleted successfully");
          setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
          setError(typeof err === "string" ? err : "Serialni o'chirib bo'lmadi.");
          window.scrollTo({ top: 0, behavior: "smooth" });
          console.error("Error deleting series:", err);
        }
      },
    });
  };

  // Original handleInputChange
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setFormErrors((prev) => ({ ...prev, [name]: "" }));
  };

  // Original handleFileChange
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    setFormData((prev) => ({ ...prev, image: file }));
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setImagePreview(reader.result);
      reader.readAsDataURL(file);
    } else {
      setImagePreview(null);
    }
  };

  // Original validateForm
  const validateForm = (isEpisode) => {
    const errors = {};
    if (!formData.title.trim()) errors.title = "Title is required";
    if (isEpisode) {
      if (!formData.episodeNumber)
        errors.episodeNumber = "Episode number is required";
      if (!formData.videoUrl.trim()) errors.videoUrl = "Video URL is required";
    } else {
      if (!formData.status) errors.status = "Status is required";
      if (editSeries && !editSeries.subscriptionBased && !formData.monthlyPrice && !formData.quarterlyPrice
          && (editSeries.monthlyPrice != null || editSeries.quarterlyPrice != null)) {
        errors.price = "Serial hech bir tarifga kirmaydi — narxni o'chirsangiz, uni sotib olib bo'lmaydi. Kamida bitta narx kiriting.";
      }
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Original handleUpdateSeries
  const handleUpdateSeries = async (e) => {
    e.preventDefault();
    if (!validateForm(false)) return;

    const form = new FormData();
    form.append("title", formData.title);
    form.append("status", formData.status);
    if (formData.monthlyPrice) form.append("monthlyPrice", formData.monthlyPrice);
    if (formData.quarterlyPrice) form.append("quarterlyPrice", formData.quarterlyPrice);
    // Galochka olib tashlansa havola yuborilmaydi — backend Telegram ma'lumotini tozalaydi.
    if (formData.telegramFree && formData.telegramFreeUrl.trim()) {
      form.append("telegramFreeUrl", formData.telegramFreeUrl.trim());
      if (formData.telegramFreeCount) form.append("telegramFreeCount", formData.telegramFreeCount);
    }
    if (formData.bunnyCollectionId) form.append("bunnyCollectionId", formData.bunnyCollectionId);
    (formData.genreIds || []).forEach((id) => form.append("genreIds", id));
    if (formData.image) {
      form.append("image", formData.image);
    }

    try {
      const updatedSeries = await updateSeries(editSeries.id, form);
      setSeries((prev) =>
        prev.map((s) => (s.id === editSeries.id ? updatedSeries : s))
      );
      setEditSeries(null);
      setFormData({
        title: "",
        episodeNumber: "",
        videoUrl: "",
        image: null,
        status: "",
        monthlyPrice: "",
        quarterlyPrice: "",
        genreIds: [],
        telegramFree: false,
        telegramFreeUrl: "",
        telegramFreeCount: "",
        bunnyCollectionId: "",
      });
      setImagePreview(null);
      setError(null);
      setSuccess("Series updated successfully");
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(typeof err === "string" ? err : "Serialni yangilab bo'lmadi.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      console.error("Error updating series:", err);
    }
  };

  // Original handleUpdateEpisode
  const handleUpdateEpisode = async (e) => {
    e.preventDefault();
    if (!validateForm(true)) return;
    const scheduleError = validateSchedule(episodeSchedule);
    if (scheduleError) {
      setError(scheduleError);
      return;
    }

    const form = new FormData();
    form.append("title", formData.title);
    form.append("episodeNumber", formData.episodeNumber);
    form.append("videoUrl", formData.videoUrl);
    if (formData.image) {
      form.append("image", formData.image);
    }

    try {
      let updatedEpisode = await updateEpisode(editEpisode.id, form);
      if (editEpisode.scheduled || episodeSchedule.mode === "SCHEDULE" || !!editEpisode.notifyBuyers !== episodeSchedule.notifyBuyers) {
        updatedEpisode = await updateEpisodeSchedule(editEpisode.id, {
          publishAt: scheduleToIso(episodeSchedule),
          notifyBuyers: episodeSchedule.notifyBuyers,
        });
      }
      setEpisodes((prev) => ({
        ...prev,
        [editEpisode.seriesId]: prev[editEpisode.seriesId].map((ep) =>
          ep.id === editEpisode.id ? updatedEpisode : ep
        ),
      }));
      setEditEpisode(null);
      setFormData({
        title: "",
        episodeNumber: "",
        videoUrl: "",
        image: null,
        status: "",
        monthlyPrice: "",
        quarterlyPrice: "",
      });
      setImagePreview(null);
      setError(null);
      setSuccess("Episode updated successfully");
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(typeof err === "string" ? err : "Epizodni yangilab bo'lmadi.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      console.error("Error updating episode:", err);
    }
  };

  // Original handleDeleteEpisode
  const handleReleaseNow = (episode, seriesId) => {
    setConfirmDialog({
      isOpen: true, type: 'warning',
      title: "Hozir chiqarish",
      message: `"${episode.title}" hozir ilovada paydo bo'ladi va eslatma so'raganlarga xabar ketadi. Davom etasizmi?`,
      confirmText: "Ha, chiqarish",
      onConfirm: async () => {
        closeConfirm();
        try {
          const updated = await updateEpisodeSchedule(episode.id, { publishAt: null, notifyBuyers: !!episode.notifyBuyers });
          setEpisodes((prev) => ({
            ...prev,
            [seriesId]: prev[seriesId].map((ep) => (ep.id === episode.id ? updated : ep)),
          }));
          setError(null);
          setSuccess("Epizod chiqarildi");
          setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
          setError(typeof err === "string" ? err : "Epizodni chiqarib bo'lmadi.");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      },
    });
  };

  const handleDeleteEpisode = (episodeId, seriesId) => {
    setConfirmDialog({
      isOpen: true, type: 'danger',
      title: "Epizodni o'chirish",
      message: "Haqiqatan ham ushbu epizodni o'chirmoqchimisiz?",
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteEpisode(episodeId);
          setEpisodes((prev) => ({
            ...prev,
            [seriesId]: prev[seriesId].filter((ep) => ep.id !== episodeId),
          }));
          setError(null);
          setSuccess("Episode deleted successfully");
          setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
          setError(typeof err === "string" ? err : "Epizodni o'chirib bo'lmadi.");
          window.scrollTo({ top: 0, behavior: "smooth" });
          console.error("Error deleting episode:", err);
        }
      },
    });
  };

  // Bunny'ga oldindan yuklab qo'yilgan, hali ishlatilmagan videoni topib, video URL, epizod
  // raqami va nomini shundan to'ldiradi. Mos video topilmasa (Collection tugagan yoki
  // sozlanmagan), hech narsa taklif qilinmaydi - noto'g'ri taxminiy qiymat berishdan ko'ra,
  // admin qo'lda kiritgani ma'qul.
  const suggestVideoUrl = (seriesId) => {
    suggestRequestSeriesIdRef.current = seriesId;
    getNextVideoUrl(seriesId).then(({ videoUrl, episodeNumber }) => {
      // Admin shu orada boshqa serialga o'tgan bo'lsa, bu eskirgan javobni e'tiborsiz qoldiramiz
      if (suggestRequestSeriesIdRef.current !== seriesId) return;
      setIsSuggesting(false);
      if (!videoUrl) return;
      const s = series.find((item) => item.id === seriesId);
      setFormData((prev) => ({
        ...prev,
        videoUrl,
        ...(episodeNumber != null
          ? { episodeNumber: String(episodeNumber), title: s ? `${s.title} - ${episodeNumber}-qism` : prev.title }
          : {}),
      }));
    });
  };

  // Original handleAddEpisode
  const handleAddEpisode = async (e, seriesId) => {
    e.preventDefault();
    if (!validateForm(true)) return;
    const scheduleError = validateSchedule(episodeSchedule);
    if (scheduleError) {
      setError(scheduleError);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const form = new FormData();
    form.append("title", formData.title);
    form.append("episodeNumber", formData.episodeNumber);
    form.append("videoUrl", formData.videoUrl);
    if (formData.image) {
      form.append("image", formData.image);
    }
    appendSchedule(form, episodeSchedule);

    try {
      const newEpisode = await createEpisode(seriesId, form);
      const updatedSeriesEpisodes = [...(episodes[seriesId] || []), newEpisode];
      setEpisodes((prev) => ({
        ...prev,
        [seriesId]: updatedSeriesEpisodes,
      }));

      // Formani navbatdagi epizod uchun tozalash (yopmasdan, ketma-ket qo'shish qulay bo'lsin) -
      // nom/raqam/link Bunny'dan taklif kelgach to'ldiriladi
      setFormData((prev) => ({
        ...prev,
        title: "",
        episodeNumber: "",
        videoUrl: "",
        image: null,
      }));
      setImagePreview(null);
      setError(null);
      setSuccess(newEpisode.scheduled
        ? `Epizod rejalashtirildi: ${formatTashkent(newEpisode.publishAt)} da chiqadi`
        : "Episode added successfully");
      setEpisodeSchedule((prev) => ({ ...emptySchedule(), notifyBuyers: prev.notifyBuyers }));
      setTimeout(() => setSuccess(null), 3000);
      setIsSuggesting(true);
      suggestVideoUrl(seriesId);
    } catch (err) {
      setError(typeof err === "string" ? err : "Epizod qo'shib bo'lmadi.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      console.error("Error adding episode:", err);
    }
  };

  // Yangi funksiya: Qo'shish formasini ochish/yopish
  const toggleAddEpisodeForm = (seriesId) => {
      // Agar shu serial allaqachon ochiq bo'lsa - yopish
      if (addEpisodeSeriesId === seriesId) {
          setAddEpisodeSeriesId(null);
      } else {
          // Boshqa formani yopish
          setEditSeries(null);
          setEditEpisode(null);
          // Yangi formani ochish, nom/raqam/link Bunny'dan taklif kelgach to'ldiriladi
          setAddEpisodeSeriesId(seriesId);
          setEpisodeSchedule(emptySchedule());
          setFormData({
            title: "",
            episodeNumber: "",
            videoUrl: "",
            image: null,
            status: "",
            monthlyPrice: "",
            quarterlyPrice: "",
          });
          setImagePreview(null);
          setFormErrors({});
          setIsSuggesting(true);
          suggestVideoUrl(seriesId);
      }
  };


  // --- UI QISMI: YANADA YAXSHILANGAN DIZAYN ---
  
  const accessKind = (s) => {
    if (s.subscriptionBased) return "subscription";
    if (s.monthlyPrice != null || s.quarterlyPrice != null) return "individual";
    return "none";
  };

  const ACCESS_FILTERS = [
    { value: "all", label: "Hammasi" },
    { value: "subscription", label: "⭐ Tarifda" },
    { value: "individual", label: "💰 Alohida sotiladigan" },
    { value: "none", label: "⚠ Narxi yo'q" },
  ];

  const countByKind = (kind) => (kind === "all" ? series.length : series.filter((x) => accessKind(x) === kind).length);

  const visibleSeries = accessFilter === "all" ? series : series.filter((x) => accessKind(x) === accessFilter);
  const canReorder = accessFilter === "all";

  // Loader
  if (isLoading) {
    return (
      <div className="ml-0 md:ml-64 p-4 min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="flex flex-col items-center">
          <Loader2 className="animate-spin h-10 w-10 text-indigo-500" />
          <p className="text-gray-400 text-lg mt-4">Ma'lumotlar yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ml-0 md:ml-64 p-4 sm:p-6 lg:p-8 min-h-screen bg-gray-900 text-white">
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        type={confirmDialog.type}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText || "Ha, o'chirish"}
        onConfirm={confirmDialog.onConfirm}
        onCancel={closeConfirm}
      />
      <h1 className="text-3xl sm:text-4xl font-extrabold mb-2 text-center text-indigo-400 tracking-wider">
        Serial Kontentni Boshqarish Paneli
      </h1>
      <p className="text-center text-gray-500 text-sm mb-8 flex items-center justify-center gap-1.5">
        <ArrowUp className="w-4 h-4" />
        Tartibni o'zgartirish uchun ↑/↓ tugmalaridan foydalaning yoki tutqichni ushlab torting
      </p>
      <div className="border-b-2 border-indigo-500/50 mb-8" />
      
      {/* Xabar Bandi */}
      {error && (
        <div className="flex items-center bg-red-900/40 text-red-300 p-4 rounded-xl mb-6 shadow-xl border border-red-700/50">
            <AlertTriangle className="w-5 h-5 mr-3 flex-shrink-0" />
            <span className="font-medium">Xatolik:</span> {error}
        </div>
      )}
      {success && (
        <div className="flex items-center bg-green-900/40 text-green-300 p-4 rounded-xl mb-6 shadow-xl border border-green-700/50 animate-fade-in">
            <CheckCircle className="w-5 h-5 mr-3 flex-shrink-0" />
            <span className="font-medium">Muvaffaqiyat:</span> {success}
        </div>
      )}
      
      <div className="flex flex-wrap items-center gap-2 mb-6">
        {ACCESS_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setAccessFilter(f.value)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium border transition duration-200 ${
              accessFilter === f.value
                ? "bg-indigo-600 text-white border-indigo-400"
                : "bg-gray-800 text-gray-300 border-gray-700 hover:bg-gray-700"
            }`}
          >
            {f.label} <span className="opacity-70">({countByKind(f.value)})</span>
          </button>
        ))}
        {!canReorder && (
          <span className="text-xs text-gray-500">Tartibni o'zgartirish faqat "Hammasi" bo'limida ishlaydi</span>
        )}
      </div>

      {visibleSeries.length === 0 && (
        <p className="text-center text-gray-500 py-10">Bu bo'limda serial yo'q</p>
      )}

      {/* Seriallar Gridi (Premium Ko'rinish) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6 sm:gap-8 items-start">
        {visibleSeries.map((s, index) => (
          <div
            key={s.id}
            onDragOver={canReorder ? (e) => handleDragOver(e, s.id) : undefined}
            onDrop={canReorder ? (e) => handleDrop(e, s.id) : undefined}
            className={`bg-gray-800 shadow-2xl rounded-xl overflow-hidden border transition duration-300 hover:shadow-indigo-500/30 flex flex-col group ${
              draggedId === s.id ? "opacity-40" : ""
            } ${
              dragOverId === s.id ? "border-indigo-500 ring-2 ring-indigo-500/60" : "border-gray-700/70"
            }`}
          >
            {/* Rasm va Kengaytirish Tugmasi */}
            <div 
                className="relative w-full h-48 bg-gray-900 cursor-pointer"
                onClick={() => handleSeriesClick(s.id)}
            >
              <img
                src={getFullImageUrl(s.imagePath)}
                alt={s.title}
                className="w-full h-full object-cover transition duration-300 group-hover:opacity-80"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-40 transition-opacity">
                <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gray-900/70 text-indigo-300 text-xs font-semibold">
                  <List className="w-4 h-4" /> Epizodlar
                </span>
              </div>
            </div>
            
            {/* Ma'lumot va Boshqaruv */}
            <div className="p-4 flex flex-col flex-grow">
              <div className="flex items-center gap-2 mb-2">
                {canReorder && (
                <span
                  draggable
                  onDragStart={(e) => handleDragStart(e, s.id)}
                  onDragEnd={handleDragEnd}
                  className="cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-300 flex-shrink-0"
                  title="Ushlab tortib o'rnini almashtirish"
                >
                  <GripVertical className="w-4 h-4" />
                </span>
                )}
                <h2 className="text-lg font-bold text-white truncate flex-1" title={s.title}>
                  {s.title}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      s.status === 'PUBLISHED' ? 'bg-green-600/20 text-green-400' :
                      s.status === 'COMING_SOON' ? 'bg-yellow-600/20 text-yellow-400' :
                      'bg-red-600/20 text-red-400'
                  }`}>
                      {s.status ? s.status.replace('_', ' ') : 'NO STATUS'}
                  </span>
                  {accessKind(s) === "subscription" && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/40 whitespace-nowrap" title="Sotuvdagi tarif(lar)ga kiradi">
                          ⭐ Tarifda
                      </span>
                  )}
                  {accessKind(s) === "individual" && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/40 whitespace-nowrap" title="Alohida sotib olinadi">
                          💰 Alohida
                      </span>
                  )}
                  {accessKind(s) === "none" && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-yellow-500/20 text-yellow-300 border border-yellow-500/40 whitespace-nowrap" title="Hech bir tarifda emas, alohida narxi ham yo'q — foydalanuvchi uni sotib ololmaydi">
                          ⚠ Narxi yo'q
                      </span>
                  )}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                  {s.monthlyPrice != null && (
                      <span className="px-2 py-0.5 rounded text-xs bg-blue-600/20 text-blue-300">1oy: {s.monthlyPrice.toLocaleString()} so'm</span>
                  )}
                  {s.quarterlyPrice != null && (
                      <span className="px-2 py-0.5 rounded text-xs bg-purple-600/20 text-purple-300">3oy: {s.quarterlyPrice.toLocaleString()} so'm</span>
                  )}
                  {(s.genres || []).map((g) => (
                      <span key={g.id} className="px-2 py-0.5 rounded text-xs bg-orange-600/20 text-orange-300">{g.name}</span>
                  ))}
              </div>
              
              <div className="mt-4 flex space-x-3 border-t border-gray-700 pt-3">
                <button
                  onClick={() => handleMoveSeries(s.id, -1)}
                  disabled={!canReorder || index === 0}
                  className="p-2 bg-gray-700 text-white rounded-lg text-sm transition duration-200 hover:bg-gray-600 disabled:opacity-30 disabled:cursor-not-allowed flex items-center"
                  title="Bir pog'ona yuqoriga"
                  aria-label={`Move series ${s.title} up`}
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleMoveSeries(s.id, 1)}
                  disabled={!canReorder || index === series.length - 1}
                  className="p-2 bg-gray-700 text-white rounded-lg text-sm transition duration-200 hover:bg-gray-600 disabled:opacity-30 disabled:cursor-not-allowed flex items-center"
                  title="Bir pog'ona pastga"
                  aria-label={`Move series ${s.title} down`}
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleEditSeriesClick(s)}
                  className="p-2 bg-indigo-600 text-white rounded-lg text-sm transition duration-200 hover:bg-indigo-700 shadow-lg shadow-indigo-500/20 flex items-center"
                  title="Serialni tahrirlash"
                  aria-label={`Edit series ${s.title}`}
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDeleteSeries(s.id)}
                  className="p-2 bg-red-600 text-white rounded-lg text-sm transition duration-200 hover:bg-red-700 shadow-lg shadow-red-500/20 flex items-center"
                  title="Serialni o'chirish"
                  aria-label={`Delete series ${s.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            
          </div>
        ))}
      </div>


      {/* --- EPIZODLAR OYNASI (serial kartasi bosilganda) --- */}
      {expandedItem && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-start justify-center p-2 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.target === e.currentTarget && handleSeriesClick(expandedItem.id)}
        >
          <div className="w-full max-w-5xl my-auto bg-gray-800 rounded-2xl border border-gray-700 shadow-2xl text-white">
            <div className="flex items-center gap-4 p-4 sm:p-6 border-b border-gray-700">
              <img
                src={getFullImageUrl(expandedItem.imagePath)}
                alt={expandedItem.title}
                className="w-14 h-20 sm:w-16 sm:h-24 object-cover rounded-lg flex-shrink-0 border border-gray-700"
              />
              <div className="flex-1 min-w-0">
                <h2 className="text-xl sm:text-2xl font-bold text-white break-words">{expandedItem.title}</h2>
                <p className="text-sm text-gray-400 mt-1">
                  {(episodes[expandedItem.id] || []).length} ta epizod
                  {(episodes[expandedItem.id] || []).some((ep) => ep && ep.scheduled) &&
                    ` · ${(episodes[expandedItem.id] || []).filter((ep) => ep && ep.scheduled).length} ta rejalashtirilgan`}
                </p>
              </div>
              <button
                onClick={() => handleSeriesClick(expandedItem.id)}
                className="p-2 rounded-full text-gray-400 hover:text-white hover:bg-gray-700 transition flex-shrink-0"
                aria-label="Yopish"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex flex-wrap gap-3 p-4 sm:px-6">
              <button
                onClick={() => toggleAddEpisodeForm(expandedItem.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition shadow-md ${
                  addEpisodeSeriesId === expandedItem.id
                    ? 'bg-red-600 hover:bg-red-700 shadow-red-500/30'
                    : 'bg-green-600 hover:bg-green-700 shadow-green-500/30'
                }`}
              >
                {addEpisodeSeriesId === expandedItem.id ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{addEpisodeSeriesId === expandedItem.id ? "Formani yopish" : "Yangi epizod qo'shish"}</span>
              </button>
              <button
                onClick={() => handleBackfillDurations(expandedItem.id)}
                disabled={isBackfilling}
                className="flex items-center gap-2 px-4 py-2.5 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed"
                title="Hajmi/davomiyligi yozilmagan epizodlarni Bunny'dan qayta yuklash"
              >
                {isBackfilling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4 text-yellow-400" />}
                <span>Hajm/davomiylikni yangilash</span>
              </button>
            </div>

                    {/* EPIZOD QO'SHISH FORMASI (TOGGLEABLE) */}
                    {addEpisodeSeriesId === expandedItem.id && (
                        <div className="mx-4 sm:mx-6 mb-6 p-4 sm:p-5 bg-gray-900/60 rounded-xl border border-green-700/40 shadow-inner animate-fade-in-down">
                            <h4 className="text-md font-bold text-green-400 mb-3 flex items-center space-x-2">
                                <Zap className="w-4 h-4"/>
                                <span>Yangi Epizod Ma'lumotlari</span>
                            </h4>
                            {isSuggesting && (
                                <div className="flex items-center gap-2 text-xs text-blue-300 bg-blue-900/20 border border-blue-700/40 rounded-lg px-3 py-2 mb-3">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                                    Bunny'dan epizod ma'lumotlari qidirilmoqda...
                                </div>
                            )}
                            <form
                                onSubmit={(e) => handleAddEpisode(e, expandedItem.id)}
                                className="space-y-3"
                            >
                                {/* Title Input */}
                                <div>
                                    <label
                                    htmlFor={`episode-title-add-${expandedItem.id}`}
                                    className="block text-xs font-semibold text-gray-300 uppercase mb-1"
                                    >
                                    Sarlavha <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                    id={`episode-title-add-${expandedItem.id}`}
                                    type="text"
                                    name="title"
                                    value={formData.title}
                                    onChange={handleInputChange}
                                    placeholder="Epizod sarlavhasi"
                                    disabled={isSuggesting}
                                    className={`w-full p-2.5 bg-gray-800 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white text-sm disabled:opacity-50 ${
                                        formErrors.title ? "border-red-500" : "border-gray-700"
                                    }`}
                                    aria-required="true"
                                    />
                                    {formErrors.title && (
                                    <p className="text-red-400 text-xs mt-1">
                                        {formErrors.title}
                                    </p>
                                    )}
                                </div>
                                
                                {/* Episode Number */}
                                <div>
                                    <label
                                        htmlFor={`episode-number-add-${expandedItem.id}`}
                                        className="block text-xs font-semibold text-gray-300 uppercase mb-1"
                                    >
                                        Epizod № <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        id={`episode-number-add-${expandedItem.id}`}
                                        type="number"
                                        name="episodeNumber"
                                        value={formData.episodeNumber}
                                        onChange={handleInputChange}
                                        placeholder="1"
                                        disabled={isSuggesting}
                                        className={`w-full p-2.5 bg-gray-800 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white text-sm disabled:opacity-50 ${
                                        formErrors.episodeNumber
                                            ? "border-red-500"
                                            : "border-gray-700"
                                        }`}
                                        aria-required="true"
                                    />
                                    {formErrors.episodeNumber && (
                                        <p className="text-red-400 text-xs mt-1">
                                        {formErrors.episodeNumber}
                                        </p>
                                    )}
                                </div>

                                {/* Fasl va bepul holati avtomatik hisoblanadi */}
                                <p className="text-xs text-gray-500 flex items-center gap-1.5">
                                    <Gift className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />
                                    Fasl va bonus holati epizod raqamiga qarab avtomatik belgilanadi.{" "}
                                    <Link to="/seasons" className="text-orange-400 hover:text-orange-300">Fasllarni boshqarish →</Link>
                                </p>

                                {/* Video URL */}
                                <div>
                                    <label
                                        htmlFor={`video-url-add-${expandedItem.id}`}
                                        className="block text-xs font-semibold text-gray-300 uppercase mb-1"
                                    >
                                        Video URL <span className="text-red-500">*</span>
                                        <span className="normal-case text-gray-500"> — Bunny'ga yuklangan bo'lsa avtomatik taklif qilinadi</span>
                                    </label>
                                    <input
                                        id={`video-url-add-${expandedItem.id}`}
                                        type="text"
                                        name="videoUrl"
                                        value={formData.videoUrl}
                                        onChange={handleInputChange}
                                        placeholder="Video URL manzili"
                                        disabled={isSuggesting}
                                        className={`w-full p-2.5 bg-gray-800 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white text-sm disabled:opacity-50 ${
                                        formErrors.videoUrl
                                            ? "border-red-500"
                                            : "border-gray-700"
                                        }`}
                                        aria-required="true"
                                    />
                                    {formErrors.videoUrl && (
                                        <p className="text-red-400 text-xs mt-1">
                                        {formErrors.videoUrl}
                                        </p>
                                    )}
                                </div>
                                
                                {/* Rasm Yuklash */}
                                <div>
                                    <label
                                        htmlFor={`episode-image-add-${expandedItem.id}`}
                                        className="block text-xs font-semibold text-gray-300 uppercase mb-1"
                                    >
                                        Rasm (Thumbnail) <span className="normal-case text-gray-500">— ixtiyoriy, tanlamasangiz Bunny'dan avtomatik olinadi</span>
                                    </label>
                                    <input
                                        id={`episode-image-add-${expandedItem.id}`}
                                        type="file"
                                        name="image"
                                        onChange={handleFileChange}
                                        className="w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 cursor-pointer"
                                        accept="image/*"
                                    />
                                    {imagePreview && (
                                        <img
                                            src={imagePreview}
                                            alt="Preview"
                                            className="mt-2 w-full h-24 object-contain rounded-lg border border-gray-600/50"
                                        />
                                    )}
                                </div>

                                <PublishSchedule
                                    compact
                                    value={episodeSchedule}
                                    onChange={setEpisodeSchedule}
                                    episodeNumber={formData.episodeNumber}
                                    lastScheduledAt={(episodes[expandedItem.id] || []).filter((ep) => ep && ep.scheduled && ep.publishAt).map((ep) => ep.publishAt).sort().pop()}
                                />

                                <button
                                    type="submit"
                                    disabled={isSuggesting}
                                    className="w-full bg-indigo-600 text-white px-4 py-2.5 rounded-lg hover:bg-indigo-700 transition-colors font-bold flex items-center justify-center space-x-2 mt-4 shadow-md shadow-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {episodeSchedule.mode === "SCHEDULE" ? <Clock className="w-5 h-5" /> : <Save className="w-5 h-5" />}
                                    <span>{episodeSchedule.mode === "SCHEDULE" ? "Rejalashtirish" : "Saqlash va Qo'shish"}</span>
                                </button>
                            </form>
                        </div>
                    )}

            <div className="px-4 sm:px-6 pb-6">
              {!episodes[expandedItem.id] ? (
                <div className="flex items-center justify-center py-10 text-gray-400">
                  <Loader2 className="w-6 h-6 animate-spin mr-2" /> Yuklanmoqda...
                </div>
              ) : episodes[expandedItem.id].length === 0 ? (
                <p className="text-gray-500 text-sm italic py-6 text-center">Epizodlar mavjud emas.</p>
              ) : (
                <div className="rounded-xl border border-gray-700/70 divide-y divide-gray-700/70 overflow-hidden">
                  {episodes[expandedItem.id].map((ep) => (
                    <div
                      key={ep.id}
                      className={`flex flex-col sm:flex-row sm:items-center gap-3 px-3 sm:px-4 py-3 transition ${
                        ep.scheduled ? 'bg-sky-950/30 hover:bg-sky-950/50' : 'bg-gray-800 hover:bg-gray-700/50'
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-10 flex-shrink-0 text-center">
                          <div className="text-lg font-bold text-white leading-none">{ep.episodeNumber}</div>
                          {ep.seasonNumber != null && (
                            <div className="text-[11px] text-orange-400 mt-1">S{ep.seasonNumber}</div>
                          )}
                        </div>
                        <div className="w-24 h-14 flex-shrink-0 rounded-md overflow-hidden bg-gray-900 border border-gray-700 hidden sm:block">
                          {ep.thumbnail ? (
                            <img src={getFullImageUrl(ep.thumbnail)} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Video className="w-5 h-5 text-gray-600" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm sm:text-base font-medium text-gray-100 break-words">{ep.title}</p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-gray-400">
                            {(ep.durationHours || ep.durationMinutes || ep.durationSeconds) ? (
                              <span>⏱ {ep.durationHours ? `${ep.durationHours}:` : ""}{String(ep.durationMinutes || 0).padStart(2, "0")}:{String(ep.durationSeconds || 0).padStart(2, "0")}</span>
                            ) : null}
                            {ep.fileSizeMb ? <span>{Math.round(ep.fileSizeMb)} MB</span> : null}
                            {ep.free && (
                              <span className="flex items-center gap-1 text-yellow-400"><Gift className="w-3.5 h-3.5" />Bepul</span>
                            )}
                            {ep.scheduled && (
                              <span className="flex items-center gap-1 text-sky-300" title="Shu vaqtgacha ilovada 'Tez kunda'">
                                <Clock className="w-3.5 h-3.5" />{formatTashkent(ep.publishAt)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:flex-shrink-0 pl-[52px] sm:pl-0">
                        {ep.scheduled && (
                          <button
                            onClick={() => handleReleaseNow(ep, expandedItem.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600/20 text-sky-300 hover:bg-sky-600/30 transition"
                          >
                            <Zap className="w-3.5 h-3.5" /> Hozir chiqarish
                          </button>
                        )}
                        <button
                          onClick={() => handleEditEpisodeClick(ep)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30 transition"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Tahrirlash
                        </button>
                        <button
                          onClick={() => handleDeleteEpisode(ep.id, expandedItem.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600/20 text-red-300 hover:bg-red-600/30 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> O'chirish
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL (Tahrirlash) --- */}
      {(editSeries || editEpisode) && (
        <div
          className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4 backdrop-blur-sm animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.target === e.currentTarget && (setEditSeries(null) || setEditEpisode(null))} // Click outside to close
          ref={modalRef}
        >
          <div className="bg-gray-800 p-6 sm:p-8 rounded-xl w-full max-w-2xl shadow-3xl border border-indigo-700/50 transform transition-all duration-300 max-h-[90vh] overflow-y-auto text-white">
            
            {/* Modal Sarlavha va Yopish */}
            <div className="flex justify-between items-center mb-6 border-b border-gray-700/50 pb-3">
              <h2 className="text-2xl font-bold text-indigo-400">
                {editSeries ? 'Serialni Tahrirlash' : 'Epizodni Tahrirlash'}
              </h2>
              <button
                onClick={() => { setEditSeries(null); setEditEpisode(null); setFormData({ title: "", episodeNumber: "", videoUrl: "", image: null, status: "", monthlyPrice: "", quarterlyPrice: "" }); setFormErrors({}); setImagePreview(null); }}
                className="text-gray-400 hover:text-white transition duration-200 p-1 rounded-full hover:bg-gray-700"
                aria-label="Close modal"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            
            {/* Modal Xatolik xabari */}
            {error && (
              <div className="bg-red-900/40 text-red-300 p-3 rounded-lg mb-4 text-sm border border-red-700">
                {error}
              </div>
            )}

            {editSeries ? (
              // SERIALNI TAHRIRLASH FORMASI
              <form onSubmit={handleUpdateSeries} className="space-y-4">
                {/* Title Input */}
                <div>
                  <label htmlFor="series-title" className="block text-sm font-medium text-gray-300 mb-2">
                    Serial Sarlavhasi <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="series-title"
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleInputChange}
                    placeholder="Serial nomini kiriting"
                    className={`w-full p-3 bg-gray-900 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner text-white ${formErrors.title ? "border-red-500" : "border-gray-700"}`}
                    aria-required="true"
                  />
                  {formErrors.title && (<p className="text-red-400 text-xs mt-1">{formErrors.title}</p>)}
                </div>
                
                {/* Status Select */}
                <div>
                  <label htmlFor="series-status" className="block text-sm font-medium text-gray-300 mb-2">
                    Holat <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="series-status"
                    name="status"
                    value={formData.status}
                    onChange={handleInputChange}
                    className={`w-full p-3 bg-gray-900 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner text-white ${formErrors.status ? "border-red-500" : "border-gray-700"}`}
                    aria-required="true"
                  >
                    <option value="" disabled className='bg-gray-700'>Holatni tanlang</option>
                    <option value="COMING_SOON" className='bg-gray-700'>Tez kunda</option>
                    <option value="PUBLISHED" className='bg-gray-700'>Efirda / Nashr etilgan</option>
                    <option value="UNLISTED" className='bg-gray-700'>Yashirin</option>
                    <option value="ARCHIVED" className='bg-gray-700'>Arxivlangan</option>
                    <option value="DRAFT" className='bg-gray-700'>Qoralama</option>
                    <option value="REMOVED" className='bg-gray-700'>O'chirilgan</option>
                  </select>
                  {formErrors.status && (<p className="text-red-400 text-xs mt-1">{formErrors.status}</p>)}
                </div>

                {/* Tariflar: serial qaysi tariflarga kirishi "Tariflar" sahifasida belgilanadi */}
                <p className="text-xs text-gray-400 -mb-1">
                  {editSeries.subscriptionBased
                    ? "⭐ Bu serial sotuvdagi tarif(lar)ga kiradi. Quyidagi narx — serialni alohida sotib olish narxi (ixtiyoriy): foydalanuvchi tarifni yoki faqat shu serialni tanlaydi."
                    : "Bu serial hozir hech bir sotuvdagi tarifga kirmaydi, shuning uchun uni faqat o'z narxi bilan sotib olish mumkin. Tarifga qo'shish — \"Tariflar\" sahifasida."}
                </p>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="series-monthly-price" className="block text-sm font-medium text-gray-300 mb-2">
                      1 Oylik narx <span className="text-gray-500 text-xs">(ixtiyoriy)</span>
                    </label>
                    <input
                      id="series-monthly-price"
                      type="number"
                      min="0"
                      name="monthlyPrice"
                      value={formData.monthlyPrice}
                      onChange={handleInputChange}
                      placeholder="Masalan: 15000"
                      className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="series-quarterly-price" className="block text-sm font-medium text-gray-300 mb-2">
                      3 Oylik narx <span className="text-gray-500 text-xs">(ixtiyoriy)</span>
                    </label>
                    <input
                      id="series-quarterly-price"
                      type="number"
                      min="0"
                      name="quarterlyPrice"
                      value={formData.quarterlyPrice}
                      onChange={handleInputChange}
                      placeholder="Masalan: 40000"
                      className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white"
                    />
                  </div>
                  {formErrors.price && (<p className="col-span-2 text-red-400 text-xs -mt-2">{formErrors.price}</p>)}
                </div>

                {/* Bepul qismlar: ilovada doim 1-qism bepul, qo'shimchalari Telegram kanalda */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2 flex items-center gap-2">
                    <Gift className="w-4 h-4 text-yellow-400" />
                    Bepul qismlar
                  </label>
                  <p className="text-xs text-gray-500 mb-2">Ilovada har serialning 1-qismi avtomatik bepul bo'ladi.</p>
                  <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!formData.telegramFree}
                      onChange={(e) => setFormData((prev) => ({ ...prev, telegramFree: e.target.checked }))}
                      className="w-4 h-4 accent-indigo-500"
                    />
                    Telegram'da bepul qismlar bor
                  </label>
                  {formData.telegramFree && (
                    <div className="mt-3 space-y-3">
                      <input
                        type="url"
                        name="telegramFreeUrl"
                        value={formData.telegramFreeUrl}
                        onChange={handleInputChange}
                        placeholder="Telegram kanal havolasi, masalan: https://t.me/kanal_nomi"
                        className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white"
                      />
                      <input
                        type="number"
                        min="1"
                        name="telegramFreeCount"
                        value={formData.telegramFreeCount}
                        onChange={handleInputChange}
                        placeholder="Telegramdagi qismlar soni, masalan: 20"
                        className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white"
                      />
                    </div>
                  )}
                </div>

                {/* Bunny Collection ID */}
                <div>
                  <label htmlFor="series-bunny-collection" className="block text-sm font-medium text-gray-300 mb-2 flex items-center gap-2">
                    <Video className="w-4 h-4 text-blue-400" />
                    Bunny Collection ID <span className="text-gray-500 text-xs">(ixtiyoriy)</span>
                  </label>
                  <input
                    id="series-bunny-collection"
                    type="text"
                    name="bunnyCollectionId"
                    value={formData.bunnyCollectionId}
                    onChange={handleInputChange}
                    placeholder="Collection ID yoki Bunny dashboard havolasini joylashtiring"
                    className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-white"
                  />
                </div>

                {/* Janr Tanlash */}
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Janrlar <span className="text-gray-500 text-xs">(ixtiyoriy)</span>
                  </label>
                  {genres.length === 0 ? (
                    <p className="text-gray-500 text-sm italic">Janrlar topilmadi.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {genres.map((genre) => {
                        const isSelected = (formData.genreIds || []).includes(genre.id);
                        return (
                          <button
                            type="button"
                            key={genre.id}
                            onClick={() => toggleGenre(genre.id)}
                            className={`px-3 py-1.5 rounded-full text-sm font-medium border transition ${
                              isSelected
                                ? "bg-indigo-600 border-indigo-500 text-white"
                                : "bg-gray-900 border-gray-700 text-gray-300 hover:bg-gray-700/50"
                            }`}
                          >
                            {genre.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Rasm Yuklash */}
                <div>
                  <label htmlFor="series-image" className="block text-sm font-medium text-gray-300 mb-2">
                    Serial Rasmi
                  </label>
                  <input
                    id="series-image"
                    type="file"
                    name="image"
                    onChange={handleFileChange}
                    className="w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 cursor-pointer"
                    accept="image/*"
                  />
                  {imagePreview && (
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="mt-2 w-24 h-20 object-contain rounded-lg border-2 border-gray-600"
                    />
                  )}
                </div>

                <div className="flex justify-end space-x-3 pt-4">
                  <button type="button" onClick={() => { setEditSeries(null); setFormData({ title: "", episodeNumber: "", videoUrl: "", image: null, status: "", monthlyPrice: "", quarterlyPrice: "" }); setFormErrors({}); setImagePreview(null); }}
                    className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors font-medium">
                    Bekor qilish
                  </button>
                  <button type="submit" className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors font-medium flex items-center space-x-2 shadow-md shadow-indigo-500/30">
                    <Save className="w-4 h-4" />
                    <span>Saqlash</span>
                  </button>
                </div>
              </form>
            ) : (
              // EPIZODNI TAHRIRLASH FORMASI
              <form onSubmit={handleUpdateEpisode} className="space-y-4">
                {/* Title Input */}
                <div>
                  <label htmlFor="edit-episode-title" className="block text-sm font-medium text-gray-300 mb-2">
                    Epizod Sarlavhasi <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="edit-episode-title"
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleInputChange}
                    placeholder="Epizod sarlavhasini kiriting"
                    className={`w-full p-3 bg-gray-900 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner text-white ${formErrors.title ? "border-red-500" : "border-gray-700"}`}
                    aria-required="true"
                  />
                  {formErrors.title && (<p className="text-red-400 text-xs mt-1">{formErrors.title}</p>)}
                </div>
                
                {/* Episode Number */}
                <div>
                    <label htmlFor="edit-episode-number" className="block text-sm font-medium text-gray-300 mb-2">
                        Epizod Raqami <span className="text-red-500">*</span>
                    </label>
                    <input
                        id="edit-episode-number"
                        type="number"
                        name="episodeNumber"
                        value={formData.episodeNumber}
                        onChange={handleInputChange}
                        placeholder="Epizod raqami"
                        className={`w-full p-3 bg-gray-900 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner text-white text-base ${formErrors.episodeNumber ? "border-red-500" : "border-gray-700"}`}
                        aria-required="true"
                    />
                    {formErrors.episodeNumber && (<p className="text-red-400 text-xs mt-1">{formErrors.episodeNumber}</p>)}
                </div>

                {/* Fasl va bepul holati avtomatik hisoblanadi */}
                <p className="text-xs text-gray-500 flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />
                    Fasl va bonus holati epizod raqamiga qarab avtomatik belgilanadi.{" "}
                    <Link to="/seasons" className="text-orange-400 hover:text-orange-300">Fasllarni boshqarish →</Link>
                </p>

                {/* Video URL */}
                <div>
                    <label htmlFor="edit-video-url" className="block text-sm font-medium text-gray-300 mb-2">
                        Video URL <span className="text-red-500">*</span>
                    </label>
                    <input
                        id="edit-video-url"
                        type="text"
                        name="videoUrl"
                        value={formData.videoUrl}
                        onChange={handleInputChange}
                        placeholder="Video URL manzilini kiriting"
                        className={`w-full p-3 bg-gray-900 border rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner text-white text-base ${formErrors.videoUrl ? "border-red-500" : "border-gray-700"}`}
                        aria-required="true"
                    />
                    {formErrors.videoUrl && (<p className="text-red-400 text-xs mt-1">{formErrors.videoUrl}</p>)}
                </div>

                {/* Rasm Yuklash */}
                <div>
                  <label htmlFor="edit-episode-image" className="block text-sm font-medium text-gray-300 mb-2">
                    Epizod Rasmi
                  </label>
                  <input
                    id="edit-episode-image"
                    type="file"
                    name="image"
                    onChange={handleFileChange}
                    className="w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 cursor-pointer"
                    accept="image/*"
                  />
                  {imagePreview && (
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="mt-2 w-24 h-20 object-contain rounded-lg border-2 border-gray-600"
                    />
                  )}
                </div>

                <PublishSchedule
                  value={episodeSchedule}
                  onChange={setEpisodeSchedule}
                  episodeNumber={formData.episodeNumber}
                />
                {!editEpisode.scheduled && episodeSchedule.mode === "SCHEDULE" && (
                  <p className="text-xs text-yellow-400 -mt-2">
                    Diqqat: bu qism hozir ilovada bor. Rejalashtirsangiz, belgilangan vaqtgacha ilovadan yashiriladi.
                  </p>
                )}

                <div className="flex justify-end space-x-3 pt-4">
                  <button type="button" onClick={() => { setEditEpisode(null); setFormData({ title: "", episodeNumber: "", videoUrl: "", image: null, status: "", monthlyPrice: "", quarterlyPrice: "" }); setFormErrors({}); setImagePreview(null); }}
                    className="bg-gray-600 text-white px-4 py-2 rounded-lg hover:bg-gray-700 transition-colors font-medium">
                    Bekor qilish
                  </button>
                  <button type="submit" className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors font-medium flex items-center space-x-2 shadow-md shadow-indigo-500/30">
                    <Save className="w-4 h-4" />
                    <span>Saqlash</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SeriesList;  

