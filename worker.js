function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

async function handleContactPost(request, env) {
  if (!env.RESEND_API_KEY) {
    return jsonResponse(
      { error: "Service de messagerie non configuré (RESEND_API_KEY manquant)." },
      500
    );
  }

  const toEmail = (env.CONTACT_TO_EMAIL || "mathis.pajot85@gmail.com").trim();
  const fromEmail = (
    env.CONTACT_FROM_EMAIL || "CEPO Candidatures <onboarding@resend.dev>"
  ).trim();

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ error: "Format de requête invalide (multipart/form-data attendu)." }, 400);
  }

  const firstName = String(formData.get("firstName") || "").trim();
  const lastName = String(formData.get("lastName") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const degree = String(formData.get("degree") || "").trim();
  const sponsor = String(formData.get("sponsor") || "").trim();
  const motivation = String(formData.get("motivation") || "").trim();
  const certify = String(formData.get("certify") || "") === "true";

  if (!firstName || !lastName || !email || !degree || !sponsor || !motivation || !certify) {
    return jsonResponse(
      { error: "Veuillez renseigner tous les champs obligatoires et cocher la certification." },
      400
    );
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return jsonResponse({ error: "Adresse électronique invalide." }, 400);
  }

  // Traitement des pièces jointes (PDF, DOC, DOCX)
  const rawFiles = formData.getAll("files");
  const attachments = [];
  const allowedExtensions = [".pdf", ".doc", ".docx"];
  const maxFileSize = 10 * 1024 * 1024; // 10 Mo par fichier
  const maxTotalSize = 20 * 1024 * 1024; // 20 Mo au total
  let totalSize = 0;

  for (const item of rawFiles) {
    if (!item || typeof item === "string" || !item.name || item.size === 0) {
      continue;
    }

    const lowerName = item.name.toLowerCase();
    const hasValidExt = allowedExtensions.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt) {
      return jsonResponse(
        { error: `Format de fichier non autorisé pour « ${item.name} » (PDF, DOC ou DOCX uniquement).` },
        400
      );
    }

    if (item.size > maxFileSize) {
      return jsonResponse(
        { error: `Le fichier « ${item.name} » dépasse la limite de 10 Mo.` },
        400
      );
    }

    totalSize += item.size;
    if (totalSize > maxTotalSize) {
      return jsonResponse(
        { error: "La taille totale des pièces jointes dépasse 20 Mo." },
        400
      );
    }

    const buffer = await item.arrayBuffer();
    attachments.push({
      filename: item.name,
      content: arrayBufferToBase64(buffer),
    });
  }

  const attachmentListText =
    attachments.length > 0
      ? attachments.map((a) => a.filename).join(", ")
      : "Aucune pièce jointe";

  const htmlBody = `
    <div style="font-family: Georgia, 'Times New Roman', serif; color: #16181D; line-height: 1.6; max-width: 680px;">
      <h2 style="color: #0D223E; border-bottom: 2px solid #86682E; padding-bottom: 8px;">
        Nouvelle candidature — Centre d'étude politique de l'ouest
      </h2>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
        <tr>
          <td style="padding: 6px 0; font-weight: bold; width: 210px; color: #0D223E;">Candidat :</td>
          <td style="padding: 6px 0;">${escapeHtml(firstName)} ${escapeHtml(lastName)}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; font-weight: bold; color: #0D223E;">Adresse électronique :</td>
          <td style="padding: 6px 0;"><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></td>
        </tr>
        <tr>
          <td style="padding: 6px 0; font-weight: bold; color: #0D223E;">Formation / Diplôme :</td>
          <td style="padding: 6px 0;">${escapeHtml(degree)}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; font-weight: bold; color: #0D223E;">Référent académique :</td>
          <td style="padding: 6px 0;">${escapeHtml(sponsor)}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; font-weight: bold; color: #0D223E;">Pièces jointes (${attachments.length}) :</td>
          <td style="padding: 6px 0;">${escapeHtml(attachmentListText)}</td>
        </tr>
      </table>
      <h3 style="color: #0D223E; margin-bottom: 8px;">Lettre de motivation et présentation de l'essai</h3>
      <div style="background: #F6F2E9; border-left: 3px solid #0D223E; padding: 14px 16px; white-space: pre-wrap;">${escapeHtml(motivation)}</div>
      <p style="font-size: 12px; color: #5B616E; margin-top: 20px;">
        Attestation sur l'honneur validée par le candidat (18 ans révolus, détention d'une Licence, rédaction intégrale sans IA).
      </p>
    </div>
  `;

  const textBody = [
    "NOUVELLE CANDIDATURE — CENTRE D'ÉTUDE POLITIQUE DE L'OUEST",
    "------------------------------------------------------------",
    `Candidat : ${firstName} ${lastName}`,
    `Email : ${email}`,
    `Formation / Diplôme : ${degree}`,
    `Référent académique : ${sponsor}`,
    `Pièces jointes (${attachments.length}) : ${attachmentListText}`,
    "",
    "Lettre de motivation et présentation de l'essai :",
    motivation,
    "",
    "Attestation sur l'honneur validée par le candidat.",
  ].join("\n");

  const resendPayload = {
    from: fromEmail,
    to: [toEmail],
    reply_to: email,
    subject: `[Candidature CEPO] ${firstName} ${lastName} — ${degree}`,
    html: htmlBody,
    text: textBody,
  };

  if (attachments.length > 0) {
    resendPayload.attachments = attachments;
  }

  try {
    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(resendPayload),
    });

    const resendData = await resendRes.json().catch(() => ({}));

    if (!resendRes.ok) {
      console.error("Erreur Resend:", resendRes.status, resendData);
      return jsonResponse(
        {
          error:
            resendData?.message ||
            "Échec de l'envoi du courriel auprès du prestataire.",
        },
        502
      );
    }

    return jsonResponse({ ok: true, id: resendData.id || null }, 200);
  } catch (err) {
    console.error("Erreur réseau Resend:", err);
    return jsonResponse(
      { error: "Erreur réseau lors de la transmission du dossier." },
      502
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Route POST /api/contact : envoi du dossier de candidature par email
    if (url.pathname === "/api/contact") {
      if (request.method !== "POST") {
        return jsonResponse(
          { error: "Méthode non autorisée" },
          405,
          { Allow: "POST" }
        );
      }
      return handleContactPost(request, env);
    }

    // Route /api/views : compteur de lectures
    if (url.pathname === "/api/views") {
      if (!env.VIEWS_KV) {
        return jsonResponse({ error: "VIEWS_KV non configuré" }, 500);
      }

      if (request.method !== "GET" && request.method !== "POST") {
        return jsonResponse(
          { error: "Méthode non autorisée" },
          405,
          { Allow: "GET, POST" }
        );
      }

      const rawSlug = (url.searchParams.get("slug") || "global").trim().slice(0, 120);
      const slug = rawSlug.replace(/[^a-zA-Z0-9._-]/g, "_") || "global";
      const key = `views:${slug}`;

      const raw = await env.VIEWS_KV.get(key);
      const parsed = raw ? parseInt(raw, 10) : 0;
      let count = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;

      if (request.method === "POST") {
        count += 1;
        await env.VIEWS_KV.put(key, String(count));
      }

      return jsonResponse({ slug, views: count }, 200);
    }

    // Pour tout le reste (HTML, CSS, JSON, images...), on sert les fichiers statiques
    return env.ASSETS.fetch(request);
  },
};
