/**
 * Parse and aggregate `subscription-userinfo` HTTP headers across multiple upstream subscriptions.
 * Standard format: `upload=1234; download=5678; total=107374182400; expire=1798761600`
 */

export function parseSubscriptionUserinfoHeader(rawHeader) {
    if (!rawHeader || typeof rawHeader !== 'string') {
        return null;
    }
    const fields = {};
    const parts = rawHeader.split(/[;,]/);
    for (const part of parts) {
        const eqIdx = part.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = part.slice(0, eqIdx).trim().toLowerCase();
        const rawVal = part.slice(eqIdx + 1).trim();
        if (!rawVal) continue;
        const num = Number(rawVal);
        if (!Number.isFinite(num)) continue;
        fields[key] = num;
    }

    const hasUpload = fields.upload !== undefined && fields.upload >= 0;
    const hasDownload = fields.download !== undefined && fields.download >= 0;
    const hasTotal = fields.total !== undefined && fields.total > 0;
    // Guard against `expire=0` (unlimited/never-expiring panels) turning into 1970-01-01
    const rawExpire = fields.expire !== undefined ? Math.floor(fields.expire) : 0;
    const expire = rawExpire > 946684800 ? rawExpire : null; // Must be > 2000-01-01 UTC

    if (!hasUpload && !hasDownload && !hasTotal && !expire) {
        return null;
    }

    const upload = hasUpload ? Math.max(0, Math.floor(fields.upload)) : 0;
    const download = hasDownload ? Math.max(0, Math.floor(fields.download)) : 0;
    const used = upload + download;
    const total = hasTotal ? Math.max(0, Math.floor(fields.total)) : 0;
    const remaining = hasTotal ? Math.max(0, total - used) : null;
    const usageRatio = hasTotal && total > 0
        ? Math.min(1, Math.max(0, used / total))
        : null;

    return {
        upload,
        download,
        used,
        total,
        remaining,
        usageRatio,
        expire,
        hasTraffic: Boolean(hasUpload || hasDownload || hasTotal),
        hasUnlimitedTotal: Boolean((hasUpload || hasDownload) && !hasTotal)
    };
}

/**
 * Aggregate multiple `subscription-userinfo` headers from heterogeneous airport sources.
 * - Sums `upload`, `download`, and `total` across all reporting sources.
 * - Picks the earliest upcoming `expire` timestamp (or earliest expired timestamp if all are expired)
 *   so client UIs surface timely renewal warnings before any member subscription drops.
 */
export function aggregateSubscriptionUserinfos(rawHeaders = []) {
    if (!Array.isArray(rawHeaders) || rawHeaders.length === 0) {
        return null;
    }

    const parsedList = [];
    for (const item of rawHeaders) {
        const parsed = typeof item === 'string'
            ? parseSubscriptionUserinfoHeader(item)
            : (item && typeof item === 'object' && ('used' in item || 'upload' in item) ? item : null);
        if (parsed) {
            parsedList.push(parsed);
        }
    }

    if (parsedList.length === 0) {
        return null;
    }

    let totalUpload = 0;
    let totalDownload = 0;
    let totalQuota = 0;
    let quotaSourceCount = 0;
    let unlimitedSourceCount = 0;
    const expires = [];

    for (const info of parsedList) {
        totalUpload += Number(info.upload) || 0;
        totalDownload += Number(info.download) || 0;
        if ((Number(info.total) || 0) > 0) {
            totalQuota += Number(info.total);
            quotaSourceCount += 1;
        } else if (info.hasUnlimitedTotal) {
            unlimitedSourceCount += 1;
        }
        if (info.expire && Number(info.expire) > 946684800) {
            expires.push(Math.floor(Number(info.expire)));
        }
    }

    let chosenExpire = null;
    if (expires.length > 0) {
        const nowSec = Math.floor(Date.now() / 1000);
        const upcoming = expires.filter(ts => ts >= nowSec).sort((a, b) => a - b);
        if (upcoming.length > 0) {
            chosenExpire = upcoming[0];
        } else {
            expires.sort((a, b) => a - b);
            chosenExpire = expires[0];
        }
    }

    const headerSegments = [
        `upload=${totalUpload}`,
        `download=${totalDownload}`
    ];
    if (totalQuota > 0) {
        headerSegments.push(`total=${totalQuota}`);
    }
    if (chosenExpire) {
        headerSegments.push(`expire=${chosenExpire}`);
    }

    const used = totalUpload + totalDownload;
    const remaining = totalQuota > 0 ? Math.max(0, totalQuota - used) : null;
    const usageRatio = totalQuota > 0 ? Math.min(1, Math.max(0, used / totalQuota)) : null;

    const summary = {
        sourceCount: parsedList.length,
        quotaSourceCount,
        unlimitedSourceCount,
        upload: totalUpload,
        download: totalDownload,
        used,
        total: totalQuota,
        remaining,
        usageRatio,
        expire: chosenExpire
    };

    return {
        header: headerSegments.join('; '),
        ...summary,
        summary
    };
}
