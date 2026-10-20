"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { getAttachment } from "@/lib/db";
import { formatBytes } from "@/lib/utils";
import type { MessageAttachment } from "@/lib/types";

function ImageThumb({ att }: { att: MessageAttachment }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    getAttachment(att.id)
      .then((stored) => {
        if (!alive) return;
        if (!stored?.blob) {
          setFailed(true);
          return;
        }
        objectUrl = URL.createObjectURL(stored.blob);
        setUrl(objectUrl);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [att.id]);

  if (failed) {
    return (
      <span className="att-doc" title="This image is no longer stored">
        <Icon.Image width={15} height={15} /> {att.name}
      </span>
    );
  }

  if (!url) return <span className="att-thumb loading" aria-label={att.name} />;

  return (
    <a className="att-thumb" href={url} target="_blank" rel="noreferrer" title={`${att.name} — open`}>
      <img src={url} alt={att.name} />
    </a>
  );
}

export default function MessageAttachments({ attachments }: { attachments?: MessageAttachment[] }) {
  if (!attachments?.length) return null;

  return (
    <div className="msg-atts">
      {attachments.map((a) =>
        a.kind === "image" ? (
          <ImageThumb key={a.id} att={a} />
        ) : (
          <span key={a.id} className="att-doc" title={`${a.name} — attached document`}>
            <Icon.FileText width={15} height={15} />
            <span className="att-doc-name">{a.name}</span>
            <small>{formatBytes(a.size)}</small>
          </span>
        )
      )}
    </div>
  );
}
