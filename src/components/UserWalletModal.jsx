import React, { useCallback, useEffect, useState } from "react";
import { Wallet, X, Plus, Minus } from "lucide-react";
import { adjustUserWallet, getUserWalletBalance, getUserWalletTransactions } from "../services/api";
import ConfirmDialog from "./ConfirmDialog";

const PAGE_SIZE = 20;

const TYPE_LABELS = {
  TOPUP: { label: "To'ldirish (Pixy)", cls: "bg-green-500/20 text-green-300 border-green-500/40" },
  PURCHASE: { label: "Xarid", cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  ADJUSTMENT: { label: "Admin tuzatishi", cls: "bg-blue-500/20 text-blue-300 border-blue-500/40" },
  TRANSFER_IN: { label: "Hisobdan o'tkazma", cls: "bg-purple-500/20 text-purple-300 border-purple-500/40" },
};

export const formatSom = (n) =>
  `${Math.abs(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;

const formatDateTime = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (x) => String(x).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const UserWalletModal = ({ user, onClose, onBalanceChange }) => {
  const [balance, setBalance] = useState(null);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sign, setSign] = useState(1);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [success, setSuccess] = useState("");

  const load = useCallback(async (p = 0) => {
    setLoading(true);
    setError("");
    try {
      const [b, tx] = await Promise.all([
        getUserWalletBalance(user.id),
        getUserWalletTransactions(user.id, { page: p, size: PAGE_SIZE }),
      ]);
      setBalance(b.balanceInSom ?? 0);
      setItems(tx.content || []);
      setPage(tx.page ?? p);
      setTotalPages(tx.totalPages ?? 0);
    } catch (e) {
      setError(typeof e === "string" ? e : "Balansni yuklashda xatolik");
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    load(0);
  }, [load]);

  const parsedAmount = parseInt(String(amount).replace(/\s/g, ""), 10);
  const amountValid = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= 10000000;
  const noteValid = note.trim().length >= 3;
  const delta = amountValid ? sign * parsedAmount : 0;
  const afterBalance = balance != null ? balance + delta : null;
  const wouldGoNegative = afterBalance != null && afterBalance < 0;
  const canSubmit = amountValid && noteValid && !wouldGoNegative && !saving;

  const submit = async () => {
    setConfirmOpen(false);
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const res = await adjustUserWallet(user.id, delta, note.trim());
      const newBalance = res.balanceInSom ?? afterBalance;
      setBalance(newBalance);
      onBalanceChange?.(newBalance);
      setSuccess(`${sign > 0 ? "Qo'shildi" : "Ayirildi"}: ${formatSom(parsedAmount)}. Yangi balans: ${formatSom(newBalance)}`);
      setAmount("");
      setNote("");
      await load(0);
    } catch (e) {
      setError(typeof e === "string" ? e : "Balansni o'zgartirishda xatolik");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center z-[100] p-4 overflow-y-auto"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-2xl bg-[#1c1e2c] rounded-xl shadow-2xl text-white my-8 border border-gray-700">
        <div className="flex items-center justify-between p-5 border-b border-gray-700">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/20">
              <Wallet className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Balans</h2>
              <p className="text-xs text-gray-400">
                ID {user.id} · {user.username || "Ismsiz"}
                {user.telegramUsername ? ` · @${user.telegramUsername}` : ""}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-700" aria-label="Yopish">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="rounded-xl bg-[#0A1811] border border-green-600/30 p-4">
            <p className="text-xs text-gray-400">Joriy balans</p>
            <p className="text-3xl font-extrabold text-amber-300 mt-1">
              {balance == null ? "…" : formatSom(balance)}
            </p>
          </div>

          {error && (
            <p className="text-red-400 bg-red-500/10 p-3 rounded-lg text-sm border border-red-400/60">{error}</p>
          )}
          {success && (
            <p className="text-green-300 bg-green-500/10 p-3 rounded-lg text-sm border border-green-500/50">{success}</p>
          )}

          <div className="rounded-xl bg-[#2a2c3e] p-4 space-y-3">
            <p className="font-semibold text-sm">Balansni tuzatish</p>
            <div className="flex gap-2">
              <button
                onClick={() => setSign(1)}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-sm font-semibold border ${
                  sign > 0 ? "bg-green-600 border-green-500" : "bg-transparent border-gray-600 text-gray-300"
                }`}
              >
                <Plus className="w-4 h-4" /> Qo'shish
              </button>
              <button
                onClick={() => setSign(-1)}
                className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-sm font-semibold border ${
                  sign < 0 ? "bg-red-600 border-red-500" : "bg-transparent border-gray-600 text-gray-300"
                }`}
              >
                <Minus className="w-4 h-4" /> Ayirish
              </button>
            </div>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Summa (so'm)"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 8))}
              className="w-full p-3 bg-[#1c1e2c] border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex flex-wrap gap-2">
              {[10000, 20000, 50000, 100000].map((v) => (
                <button
                  key={v}
                  onClick={() => setAmount(String(v))}
                  className="px-3 py-1 text-xs rounded-full bg-[#1c1e2c] border border-gray-600 hover:border-blue-500"
                >
                  {formatSom(v)}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              placeholder="Sabab (majburiy): masalan, kartaga o'tkazdi, chek #123"
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 250))}
              className="w-full p-3 bg-[#1c1e2c] border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
            {amountValid && balance != null && (
              <p className={`text-sm ${wouldGoNegative ? "text-red-400" : "text-gray-300"}`}>
                {wouldGoNegative
                  ? `Balansda faqat ${formatSom(balance)} bor — bundan ko'p ayirib bo'lmaydi`
                  : `Yangi balans: ${formatSom(afterBalance)}`}
              </p>
            )}
            <button
              disabled={!canSubmit}
              onClick={() => setConfirmOpen(true)}
              className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed font-semibold text-sm"
            >
              {saving ? "Saqlanmoqda..." : "Saqlash"}
            </button>
            <p className="text-[11px] text-gray-500">
              Foydalanuvchiga bildirishnoma yuboriladi. Har bir o'zgarish tarixda admin emaili bilan saqlanadi.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="font-semibold text-sm">Harakatlar tarixi</p>
              {loading && <span className="text-xs text-gray-400">Yuklanmoqda...</span>}
            </div>
            {items.length === 0 && !loading ? (
              <p className="text-sm text-gray-500 italic py-4 text-center">Harakatlar yo'q</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-gray-700">
                <table className="min-w-full text-left text-sm divide-y divide-gray-700">
                  <thead className="bg-[#2a2c3e] text-gray-300 text-xs">
                    <tr>
                      <th className="p-2">Sana</th>
                      <th className="p-2">Turi</th>
                      <th className="p-2">Tafsilot</th>
                      <th className="p-2 text-right">Summa</th>
                      <th className="p-2 text-right">Keyin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {items.map((t) => {
                      const type = TYPE_LABELS[t.type] || { label: t.type, cls: "bg-gray-500/20 text-gray-300 border-gray-600" };
                      const income = (t.amountInSom ?? 0) >= 0;
                      return (
                        <tr key={t.id} className="align-top">
                          <td className="p-2 text-xs text-gray-400 whitespace-nowrap">{formatDateTime(t.createdAt)}</td>
                          <td className="p-2">
                            <span className={`px-2 py-0.5 text-[11px] rounded-full border whitespace-nowrap ${type.cls}`}>
                              {type.label}
                            </span>
                          </td>
                          <td className="p-2 text-xs text-gray-300">
                            <div>{t.title}</div>
                            {t.note && <div className="text-gray-500">{t.note}</div>}
                          </td>
                          <td className={`p-2 text-right font-semibold whitespace-nowrap ${income ? "text-green-400" : "text-red-300"}`}>
                            {income ? "+" : "−"}{formatSom(t.amountInSom)}
                          </td>
                          <td className="p-2 text-right text-xs text-gray-400 whitespace-nowrap">{formatSom(t.balanceAfterInSom)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {totalPages > 1 && (
              <div className="flex items-center justify-end gap-2 mt-3 text-sm text-gray-300">
                <button
                  onClick={() => load(page - 1)}
                  disabled={page === 0 || loading}
                  className="px-3 py-1 bg-[#2a2c3e] rounded-lg disabled:opacity-40"
                >
                  ‹
                </button>
                <span>{page + 1} / {totalPages}</span>
                <button
                  onClick={() => load(page + 1)}
                  disabled={page + 1 >= totalPages || loading}
                  className="px-3 py-1 bg-[#2a2c3e] rounded-lg disabled:opacity-40"
                >
                  ›
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmOpen}
        type={sign > 0 ? "warning" : "danger"}
        title={sign > 0 ? "Balansga qo'shish" : "Balansdan ayirish"}
        message={`${user.username || `ID ${user.id}`}: ${sign > 0 ? "+" : "−"}${formatSom(parsedAmount)}. Yangi balans: ${formatSom(afterBalance ?? 0)}. Sabab: ${note.trim()}`}
        confirmText="Ha, tasdiqlash"
        onConfirm={submit}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};

export default UserWalletModal;
