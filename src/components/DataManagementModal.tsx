import React, { useRef, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppDatabase } from '../types';
import {
  exportBlocksCSV,
  exportDatabaseJSON,
  exportFinanceCSV,
  exportTasksCSV,
  parseImportedDatabase,
} from '../utils/exportUtils';

interface DataManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  db: AppDatabase;
  onImportDatabase: (nextDb: AppDatabase) => void;
  onClearAllData: () => void;
  onRestoreSampleData: () => void;
}

export const DataManagementModal: React.FC<DataManagementModalProps> = ({
  isOpen,
  onClose,
  db,
  onImportDatabase,
  onClearAllData,
  onRestoreSampleData,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const imported = parseImportedDatabase(content);
      if (!imported) {
        setFeedback({ type: 'error', text: 'فایل انتخاب‌شده ساختار معتبر پشتیبان نظم‌یار ندارد.' });
        return;
      }
      onImportDatabase(imported);
      setFeedback({ type: 'success', text: 'فایل پشتیبان با موفقیت بازیابی شد.' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h2 id="data-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
              مدیریت داده‌ها، پشتیبان‌گیری و خروجی
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="بستن پنجره"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {feedback && (
            <div
              className={`rounded-lg border px-4 py-3 text-sm ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              پشتیبان‌گیری و بازیابی کامل (JSON)
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              تمامی داده‌ها در مرورگر ذخیره می‌شوند. می‌توانید نسخه پشتیبان بگیرید یا فایل قبلی را بازیابی کنید.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  exportDatabaseJSON(db);
                  setFeedback({ type: 'success', text: 'فایل پشتیبان JSON دانلود شد.' });
                }}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
              >
                <Download className="h-4 w-4" />
                دانلود پشتیبان JSON
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="h-4 w-4" />
                بازیابی از فایل JSON
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              خروجی اکسل و گزارش جدولی (CSV فارسی)
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              فایل‌های CSV با استاندارد UTF-8 برای باز شدن صحیح حروف فارسی در اکسل آماده می‌شوند.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => exportBlocksCSV(db)}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                برنامه روزانه (CSV)
              </button>
              <button
                type="button"
                onClick={() => exportFinanceCSV(db)}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                گزارش مالی (CSV)
              </button>
              <button
                type="button"
                onClick={() => exportTasksCSV(db)}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                وظایف و اهداف (CSV)
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              داده‌های نمونه و پاک‌سازی
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              حذف داده‌های نمونه و شروع با فضای کاملاً خالی یا بازنشانی به داده‌های نمونه برای آزمایش.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                >
                  <Trash2 className="h-4 w-4" />
                  پاک کردن تمام داده‌ها و شروع خالی
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    مطمئن هستید؟ تمام اطلاعات حذف می‌شود:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllData();
                      setConfirmClear(false);
                      setFeedback({ type: 'success', text: 'تمام داده‌های نمونه و ثبت‌شده پاک شدند.' });
                    }}
                    className="whitespace-nowrap rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-700"
                  >
                    بله، پاک شود
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    انصراف
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onRestoreSampleData();
                  setConfirmClear(false);
                  setFeedback({ type: 'success', text: 'داده‌های نمونه فارسی بارگذاری شدند.' });
                }}
                className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                بارگذاری مجدد داده‌های نمونه
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
