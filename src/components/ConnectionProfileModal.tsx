import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Github,
  Globe,
  Linkedin,
  Mail,
  MessageCircle,
  Trash2,
  Twitter,
  X,
} from 'lucide-react';
import { db, type Connection } from '../db/database';
import { connectionToVCard, formatSocialUrl, sanitizeExternalUrl } from '../lib/validation';
import { ConfirmDialog } from './ui/ConfirmDialog';

interface ConnectionProfileModalProps {
  connection: Connection | null;
  onClose: () => void;
  onDeleted?: (connectionId: string) => void;
}

export function ConnectionProfileModal({
  connection,
  onClose,
  onDeleted,
}: ConnectionProfileModalProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setConfirmRemove(false);
  }, [connection?.id]);

  if (!connection) return null;

  const portfolio = sanitizeExternalUrl(connection.portfolioUrl);
  const githubUrl = formatSocialUrl('github', connection.socials.github);
  const xUrl = formatSocialUrl('x', connection.socials.x);
  const linkedinUrl = formatSocialUrl('linkedin', connection.socials.linkedin);
  const email = connection.socials.email?.trim();
  const whatsapp = connection.socials.whatsapp?.replace(/[^\d+]/g, '');

  const downloadVcf = () => {
    const blob = new Blob([connectionToVCard(connection)], { type: 'text/vcard' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${connection.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'contact'}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleFollowUp = async () => {
    await db.connections.update(connection.id, { followedUp: !connection.followedUp });
  };

  const handleConfirmDelete = async () => {
    await db.connections.delete(connection.id);
    setConfirmRemove(false);
    onDeleted?.(connection.id);
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${connection.name} profile`}
          onClick={(e) => e.stopPropagation()}
          style={{
            backgroundColor: 'var(--ft-sheet-bg)',
            color: 'var(--ft-fg)',
            borderColor: 'var(--ft-line)',
          }}
          className="liquid-sheet w-full max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl p-5 space-y-4 max-h-[90dvh] overflow-y-auto"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div
                style={{
                  backgroundColor: 'var(--ft-success-bg)',
                  color: 'var(--ft-success)',
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono-tech text-[10px]"
              >
                <CheckCircle2 className="w-3 h-3" />
                Mutual · {connection.shareMode.toUpperCase()}
              </div>
              <h2 className="font-display text-3xl leading-tight break-words">{connection.name}</h2>
              {connection.headline && (
                <p style={{ color: 'var(--ft-fg-muted)' }} className="text-sm">
                  {connection.headline}
                </p>
              )}
              <p style={{ color: 'var(--ft-fg-muted)' }} className="font-mono-tech text-[11px]">
                Met at {connection.eventTitle} · {new Date(connection.createdAt).toLocaleDateString()}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile"
              className="p-1.5 rounded-full hover:bg-black/10 transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Note */}
          {connection.note && (
            <div
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-accent)',
              }}
              className="rounded-xl border-l-2 px-3 py-2 text-xs leading-relaxed"
            >
              {connection.note}
            </div>
          )}

          {/* Skills / Tags */}
          {connection.skills.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {connection.skills.map((skill) => (
                <span
                  key={skill}
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="px-2.5 py-1 rounded-md border font-mono-tech text-[11px]"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          {/* Social & Contact Links */}
          {(portfolio || githubUrl || xUrl || linkedinUrl || email || whatsapp) && (
            <div className="flex flex-wrap gap-2">
              {portfolio && (
                <a
                  href={portfolio}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                >
                  <Globe className="w-3.5 h-3.5" style={{ color: 'var(--ft-accent)' }} />
                  Website
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </a>
              )}
              {githubUrl && (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                >
                  <Github className="w-3.5 h-3.5" />
                  GitHub
                </a>
              )}
              {xUrl && (
                <a
                  href={xUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                >
                  <Twitter className="w-3.5 h-3.5" />
                  X
                </a>
              )}
              {linkedinUrl && (
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                >
                  <Linkedin className="w-3.5 h-3.5" />
                  LinkedIn
                </a>
              )}
              {email && (
                <a
                  href={`mailto:${encodeURIComponent(email)}`}
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email
                </a>
              )}
              {whatsapp && (
                <a
                  href={`https://wa.me/${whatsapp.replace(/^\+/, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    backgroundColor: 'var(--ft-surface-raised)',
                    borderColor: 'var(--ft-line)',
                  }}
                  className="px-3 py-1.5 rounded-full border text-xs inline-flex items-center gap-1.5 hover:brightness-95 transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              )}
            </div>
          )}

          {/* Actions */}
          <div style={{ borderColor: 'var(--ft-line)' }} className="pt-3 border-t border-dashed flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFollowUp}
              style={
                connection.followedUp
                  ? {
                      backgroundColor: 'var(--ft-success-bg)',
                      color: 'var(--ft-success)',
                      borderColor: 'var(--ft-success-border)',
                    }
                  : {
                      backgroundColor: 'var(--ft-surface-raised)',
                      borderColor: 'var(--ft-line)',
                      color: 'var(--ft-fg)',
                    }
              }
              className={`flex-1 h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition ${
                connection.followedUp ? '' : 'hover:brightness-95'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {connection.followedUp ? 'Followed Up' : 'Mark Follow-Up'}
            </button>
            <button
              type="button"
              onClick={downloadVcf}
              style={{
                backgroundColor: 'var(--ft-surface-raised)',
                borderColor: 'var(--ft-line)',
                color: 'var(--ft-fg)',
              }}
              className="h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 hover:brightness-95 transition"
            >
              <Download className="w-3.5 h-3.5" />
              .vcf
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              aria-label={`Remove ${connection.name}`}
              className="h-10 w-10 rounded-xl border border-[#E14B32]/30 bg-[#E14B32]/10 text-[#E14B32] inline-flex items-center justify-center hover:bg-[#E14B32]/20 transition shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        title="Remove person?"
        message={`Remove ${connection.name} from your saved connections? This cannot be undone.`}
        confirmLabel="Remove"
        onCancel={() => setConfirmRemove(false)}
        onConfirm={handleConfirmDelete}
      />
    </>
  );
}
