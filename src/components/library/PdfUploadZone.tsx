import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';

interface PdfUploadZoneProps {
  uploading: boolean;
  onUpload: (file: File) => Promise<void>;
  onValidationError: (message: string) => void;
}

const MAX_MB = 20;

export function PdfUploadZone({
  uploading,
  onUpload,
  onValidationError,
}: PdfUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      onValidationError('Only PDF files (.pdf) are supported.');
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      onValidationError(`"${file.name}" exceeds the ${MAX_MB} MB upload limit.`);
      return;
    }
    await onUpload(file);
  };

  const handleInputChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    await handleFile(file);
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (uploading) return;
    const file = event.dataTransfer.files?.[0];
    await handleFile(file);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!uploading) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-xl border border-dashed transition-colors duration-150 px-6 py-6 text-center ${
        dragging
          ? 'border-indigo-500 bg-indigo-50/50 dark:border-indigo-400 dark:bg-indigo-950/35'
          : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-slate-600'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Select company policy PDF file"
        disabled={uploading}
      />

      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-slate-200 text-indigo-600 shadow-xs dark:bg-slate-800 dark:border-slate-700 dark:text-indigo-400">
        {uploading ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : (
          <FileUp className="h-5 w-5" aria-hidden="true" />
        )}
      </div>

      <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
        {uploading ? 'Extracting text, chunking & indexing vectors...' : 'Upload a company policy PDF'}
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Drag and drop a text-selectable .pdf file (up to {MAX_MB} MB), or browse from your computer.
      </p>

      <div className="mt-4">
        <Button
          variant="secondary"
          size="sm"
          loading={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? 'Indexing Policy...' : 'Choose PDF File'}
        </Button>
      </div>
    </div>
  );
}
