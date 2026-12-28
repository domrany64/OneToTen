const EXPORT_FIELDS = [
    'type', 'title', 'score', 'review', 'reviewLang', 'status',
    'dateConsumed', 'dateReviewed', 'tags', 'meta', 'externalLinks', 'externalUrl', 'externalSource'
];

export function createAiExport(reviews) {
    return {
        version: 1,
        exportedAt: new Date().toISOString(),
        note: 'Some imported items use a score of 0 when unrated; 0 may also be a real score.',
        reviews: Object.values(reviews || {}).map(review => {
            const exported = {};
            for (const field of EXPORT_FIELDS) {
                if (review[field] !== undefined) exported[field] = review[field];
            }
            return exported;
        })
    };
}

export function downloadAiExport(reviews) {
    const data = createAiExport(reviews);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `onetoten-ai-export-${data.exportedAt.slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    return data.reviews.length;
}