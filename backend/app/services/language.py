"""Tell which language a technician's question is written in.

A model told to "answer in the language of the question" drifts to the language
of the manuals it is given, so the assistant names the language explicitly.
This is a small, dependency-free guess: the script for non-Latin text, common
short words for Latin-script languages. None means "can't tell" (a bare error
code, say), and the caller falls back to the account's language.
"""

import re

# Non-Latin scripts: Unicode range -> language name.
_SCRIPTS = [
    (r"[ऀ-ॿ]", "Hindi"),
    (r"[਀-੿]", "Punjabi"),
    (r"[઀-૿]", "Gujarati"),
    (r"[ঀ-৿]", "Bengali"),
    (r"[஀-௿]", "Tamil"),
    (r"[ఀ-౿]", "Telugu"),
    (r"[؀-ۿ]", "Arabic"),
    (r"[֐-׿]", "Hebrew"),
    (r"[Ѐ-ӿ]", "Russian"),
    (r"[Ͱ-Ͽ]", "Greek"),
    (r"[぀-ヿ]", "Japanese"),
    (r"[가-힯]", "Korean"),
    (r"[一-鿿]", "Chinese"),
    (r"[฀-๿]", "Thai"),
]

# Short, frequent words that are rare in the other languages listed.
_WORDS = {
    "English": "the is are what how why when where which does do can should my it to of and in on for with this that there error not after before often".split(),
    "Italian": "il lo la gli le di che è come perché quando dove quale non della del dello sono ogni deve si con per una un errore caldaia cosa va fare".split(),
    "German": "der die das ist sind wie warum wann wo welche nicht und mit ein eine muss kann ich den dem des bei auf fehler kessel oft werden".split(),
    "French": "le la les est sont comment pourquoi quand où quelle quel ne pas et avec une un des du faut il je chaudière erreur quoi fréquence".split(),
    "Spanish": "el la los las es son cómo como por qué cuándo dónde cuál no y con una un del hay que se debe caldera error frecuencia".split(),
    "Portuguese": "o a os as é são como por que quando onde qual não e com uma um do da deve caldeira erro frequência".split(),
    "Polish": "jest są jak dlaczego kiedy gdzie który nie i z na się czy kocioł błąd jak często".split(),
    "Slovenian": "je so kako zakaj kdaj kje kateri ne in z na se ali kotel napaka".split(),
    "Croatian": "je su kako zašto kada gdje koji ne i s na se li kotao greška".split(),
}
# Letters that point strongly at one language.
_LETTERS = {"German": "äöüß", "Spanish": "ñ¿¡", "Portuguese": "ãõ", "Polish": "ąęłńśźż", "French": "çœ", "Slovenian": "čšž"}

_WORD_RE = re.compile(r"[^\W\d_]+", re.UNICODE)


def detect_language(text: str) -> str | None:
    for pattern, name in _SCRIPTS:
        if len(re.findall(pattern, text)) >= 2:
            return name
    words = [w.lower() for w in _WORD_RE.findall(text)]
    if len(words) < 2:  # "E 105", "F12": a code, not a sentence
        words = [w for w in words if len(w) > 1]
    if not words:
        return None
    scores = {name: sum(w in vocab for w in words) for name, vocab in _WORDS.items()}
    lowered = text.lower()
    for name, letters in _LETTERS.items():
        if any(ch in lowered for ch in letters):
            scores[name] += 1.5
    best = max(scores, key=scores.get)
    ranked = sorted(scores.values(), reverse=True)
    if ranked[0] < 1 or ranked[0] == ranked[1]:
        return None
    return best
