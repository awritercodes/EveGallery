import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, ImagePlus, Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  CampusEvent,
  EVENT_TYPES,
  EventType,
  MemoryItem,
  MemoryVisibility,
} from '../types/evegallery';
import { compressImageMax1200 } from '../utils/imageCompress';

interface MemoryModalProps {
  isOpen: boolean;
  editingMemory: MemoryItem | null;
  events: CampusEvent[];
  onClose: () => void;
  onSaveMemory: (
    data: Omit<MemoryItem, 'id' | 'createdBy' | 'isDemoSeed'>,
    editingId?: string
  ) => Promise<void>;
}

export const MemoryModal: React.FC<MemoryModalProps> = ({
  isOpen,
  editingMemory,
  events,
  onClose,
  onSaveMemory,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [linkedEventId, setLinkedEventId] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [organizingClub, setOrganizingClub] = useState('');
  const [eventType, setEventType] = useState<EventType>('Cultural');
  const [eventDate, setEventDate] = useState('2026-12-09');
  const [caption, setCaption] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [manualPhotoUrl, setManualPhotoUrl] = useState('');
  const [visibility, setVisibility] = useState<MemoryVisibility>('public');
  const [highlightMetric, setHighlightMetric] = useState('');
  const [photographer, setPhotographer] = useState('');

  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setManualPhotoUrl('');

    if (editingMemory) {
      setLinkedEventId(editingMemory.eventId ?? '');
      setEventTitle(editingMemory.eventTitle);
      setOrganizingClub(editingMemory.organizingClub);
      setEventType(editingMemory.eventType);
      setEventDate(editingMemory.eventDate);
      setCaption(editingMemory.caption);
      const imgs =
        editingMemory.imageUrls && editingMemory.imageUrls.length > 0
          ? editingMemory.imageUrls
          : editingMemory.imageUrl
            ? [editingMemory.imageUrl]
            : [];
      setPhotoUrls(imgs);
      setVisibility(editingMemory.visibility === 'private' ? 'private' : 'public');
      setHighlightMetric(editingMemory.highlightMetric ?? '');
      setPhotographer(editingMemory.photographer ?? '');
    } else {
      setLinkedEventId('');
      setEventTitle('');
      setOrganizingClub('');
      setEventType('Hackathon');
      setEventDate(new Date().toISOString().slice(0, 10));
      setCaption('');
      setPhotoUrls([]);
      setVisibility('public');
      setHighlightMetric('');
      setPhotographer('');
    }
  }, [isOpen, editingMemory]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLinkEventChange = (evtId: string) => {
    setLinkedEventId(evtId);
    const found = events.find((e) => e.id === evtId);
    if (found) {
      setEventTitle(found.title);
      setOrganizingClub(found.organizingClub);
      setEventType(found.eventType);
      setEventDate(found.date);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, Math.max(0, 10 - photoUrls.length));
    if (files.length === 0) {
      setErrorMessage('Maximum 10 photos allowed per memory entry.');
      return;
    }

    setUploadingPhotos(true);
    setErrorMessage(null);

    try {
      const uploaded: string[] = [];
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        const { dataUrl, mimeType } = await compressImageMax1200(file, 1200);
        const res = await fetch('/api/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: dataUrl, mimeType }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Failed to upload photo.');
        }
        if (json.url) {
          uploaded.push(String(json.url));
        }
      }
      setPhotoUrls((prev) => [...prev, ...uploaded].slice(0, 10));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleAddManualUrl = () => {
    const clean = manualPhotoUrl.trim();
    if (!clean) return;
    if (photoUrls.length >= 10) {
      setErrorMessage('Maximum 10 photos allowed per memory entry.');
      return;
    }
    setPhotoUrls((prev) => [...prev, clean]);
    setManualPhotoUrl('');
  };

  const handleRemovePhoto = (index: number) => {
    setPhotoUrls((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!eventTitle.trim() || !organizingClub.trim() || !caption.trim()) {
      setErrorMessage('Event Title, Organizing Club, and Reflection Text are required.');
      return;
    }
    if (photoUrls.length === 0) {
      setErrorMessage('Please upload or attach at least one photo for this memory.');
      return;
    }

    setSaving(true);
    try {
      await onSaveMemory(
        {
          eventId: linkedEventId || undefined,
          eventTitle: eventTitle.trim(),
          organizingClub: organizingClub.trim(),
          eventType,
          eventDate: eventDate.trim() || new Date().toISOString().slice(0, 10),
          caption: caption.trim(),
          imageUrl: photoUrls[0],
          imageUrls: photoUrls,
          visibility,
          highlightMetric: highlightMetric.trim() || undefined,
          photographer: photographer.trim() || undefined,
        },
        editingMemory && !editingMemory.isDemoSeed ? editingMemory.id : undefined
      );
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save memory.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={editingMemory ? 'Edit Memory Entry' : 'New Memory Journal Entry'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#131318] border border-[#262630] rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#131318]/95 backdrop-blur-md border-b border-[#262630]">
          <div>
            <h2 className="font-mona text-xl font-bold tracking-[-0.02em] text-[#F4F4F6]">
              {editingMemory ? 'Edit Diary Entry' : 'Add New Memory'}
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              Log attended campus events with photos, personal reflections, and visibility controls.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-full text-[#A1A1AA] hover:text-white hover:bg-[#262630] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {errorMessage && (
            <div className="p-3.5 rounded-2xl bg-[#F43F5E]/10 border border-[#F43F5E]/35 text-xs text-[#FDA4AF]">
              {errorMessage}
            </div>
          )}

          {/* Visibility Toggle + Optional Event Prefill */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Journal Visibility
              </label>
              <div className="grid grid-cols-2 p-1 bg-[#0A0A0C] border border-[#262630] rounded-full">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-full transition-colors ${
                    visibility === 'public'
                      ? 'bg-[#10B981] text-[#0A0A0C]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Public</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-full transition-colors ${
                    visibility === 'private'
                      ? 'bg-[#F59E0B] text-[#0A0A0C]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Private Draft</span>
                </button>
              </div>
            </div>

            {events.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Link Campus Event (Optional)
                </label>
                <select
                  value={linkedEventId}
                  onChange={(e) => handleLinkEventChange(e.target.value)}
                  className="w-full h-10 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                >
                  <option value="">Custom / Standalone Entry</option>
                  {events
                    .filter((ev) => !ev.isDemoSeed)
                    .map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.date})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Entry / Event Title *
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="e.g. Autumn Code Sprint & Demo Day"
                className="w-full h-10 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Organizing Club *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={organizingClub}
                onChange={(e) => setOrganizingClub(e.target.value)}
                placeholder="e.g. Kathmandu University Computer Club"
                className="w-full h-10 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-sm text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Category
                </label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as EventType)}
                  className="w-full h-10 px-3 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
                >
                  {EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                  Event Date *
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  placeholder="2026-12-09"
                  className="w-full h-10 px-3 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] tabular-nums focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Highlight Milestone (Optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={highlightMetric}
                onChange={(e) => setHighlightMetric(e.target.value)}
                placeholder="e.g. 28 Teams · 1st Place UI"
                className="w-full h-10 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                Photographer / Author
              </label>
              <input
                type="text"
                maxLength={100}
                value={photographer}
                onChange={(e) => setPhotographer(e.target.value)}
                placeholder="e.g. Admin Journal"
                className="w-full h-10 px-3.5 bg-[#0A0A0C] border border-[#262630] rounded-xl text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
            </div>
          </div>

          {/* Multi-Photo Upload Section */}
          <div className="space-y-3 p-4 bg-[#0A0A0C] border border-[#262630] rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#F4F4F6]">
                  Photos ({photoUrls.length}/10)
                </div>
                <p className="text-[11px] text-[#71717A]">
                  Upload multiple event photos at once or paste image URLs.
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleUploadFiles(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingPhotos || photoUrls.length >= 10}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0A0A0C] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-full transition-colors disabled:opacity-50"
                >
                  {uploadingPhotos ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingPhotos ? 'Uploading...' : 'Upload Photos'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={500}
                value={manualPhotoUrl}
                onChange={(e) => setManualPhotoUrl(e.target.value)}
                placeholder="Or paste an image URL..."
                className="flex-1 h-9 px-3 bg-[#131318] border border-[#262630] rounded-full text-xs text-[#F4F4F6] focus:outline-none focus:border-[#F59E0B]"
              />
              <button
                type="button"
                onClick={handleAddManualUrl}
                className="inline-flex items-center gap-1 px-3.5 h-9 text-xs font-medium text-[#F4F4F6] bg-[#1C1C24] border border-[#262630] hover:border-[#F59E0B] rounded-full transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add URL</span>
              </button>
            </div>

            {photoUrls.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-1">
                {photoUrls.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="relative group aspect-square rounded-xl overflow-hidden border border-[#262630] bg-[#131318]"
                  >
                    <img
                      src={url}
                      alt={`Memory photo ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {idx === 0 && (
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-full bg-black/75 text-[9px] font-medium text-[#F59E0B]">
                        Cover
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(idx)}
                      aria-label={`Remove photo ${idx + 1}`}
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white opacity-90 hover:bg-[#F43F5E] transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
              Personal Reflection / Diary Notes *
            </label>
            <textarea
              rows={4}
              required
              maxLength={2000}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write down what stood out, teammates, lessons learned, or favorite moments..."
              className="w-full p-3.5 bg-[#0A0A0C] border border-[#262630] rounded-2xl text-sm text-[#F4F4F6] leading-relaxed focus:outline-none focus:border-[#F59E0B]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#262630]">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-xs font-medium text-[#A1A1AA] hover:text-white bg-[#1B1B22] rounded-full transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingPhotos}
              className="px-6 py-2 text-xs font-semibold text-white bg-[#F43F5E] hover:bg-[#E11D48] rounded-full transition-colors disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : editingMemory
                  ? 'Save Changes'
                  : visibility === 'private'
                    ? 'Save Private Draft'
                    : 'Publish Memory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
