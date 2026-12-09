const clip = (lot, id, label) => ({ lot, id, label });
export const contrasts = [
    {
        id: 'dental', title: 'Dental fricatives', description: 'For /θ/, a narrow gap near the upper teeth lets air pass. /t/ closes and releases at the ridge behind the teeth.',
        compare: 'Try “thin” and “tin”. Listen back for continuous airflow versus a brief release. “This” starts with the voiced dental fricative /ð/.',
        example: [clip('j3', 'clip-a', 'thin'), clip('j3', 'clip-b', 'tin')],
        transfer: [clip('j3', 'clip-k', 'three'), clip('j3', 'clip-l', 'tree')],
    },
    {
        id: 'voicing', title: 'Voicing contrasts', description: '/f/ and /v/ both use the lower lip and upper teeth. /v/ often includes vocal-fold vibration.',
        compare: 'Try “fan” and “van”. With a light touch at your throat, compare the onset without forcing your voice.',
        example: [clip('j4', 'voicing-a', 'fan'), clip('j4', 'voicing-b', 'van')],
        transfer: [clip('j4', 'voicing-c', 'fine'), clip('j4', 'voicing-d', 'vine')],
    },
    {
        id: 'vowels', title: 'English vowel contrasts', description: 'Listen to the vowel qualities in “ship” and “sheep”. Relative duration varies with accent, context and speaking rate.',
        compare: 'Repeat both words in the same carrier phrase. Compare the sound quality as well as length.',
        example: [clip('j4', 'vowel-a', 'ship'), clip('j4', 'vowel-b', 'sheep')],
        transfer: [clip('j4', 'vowel-c', 'live'), clip('j4', 'vowel-d', 'leave')],
    },
    {
        id: 'stress', title: 'Lexical stress', description: 'Compare the first syllable in the noun “record” and the second syllable in the verb “record”. Prominence can involve duration, pitch, intensity and vowel quality.',
        compare: 'Try “a record” and “to record”. Listen for which syllable stands out in each phrase.',
        example: [clip('j4', 'stress-a', 'First syllable'), clip('j4', 'stress-b', 'Second syllable')],
        transfer: [clip('j4', 'stress-c', 'First syllable'), clip('j4', 'stress-d', 'Second syllable')],
    },
];
