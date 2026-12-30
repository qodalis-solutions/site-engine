// The few texts the renderer writes itself, by primary language subtag (the site's language). Unknown: English.
import { ENGLISH_MONTHS } from './template';

interface Texts {
    months: string[];
    unavailable: string;
    previous: string;
    next: string;
}

const numbered = (suffix: string): string[] => Array.from({ length: 12 }, (_, i) => `${i + 1}${suffix}`);

const TEXTS: Record<string, Texts> = {
    en: { months: ENGLISH_MONTHS, unavailable: 'This content is not available right now.', previous: 'Previous', next: 'Next' },
    de: { months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'], unavailable: 'Dieser Inhalt ist gerade nicht verfügbar.', previous: 'Zurück', next: 'Weiter' },
    es: { months: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], unavailable: 'Este contenido no está disponible ahora.', previous: 'Anterior', next: 'Siguiente' },
    fr: { months: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], unavailable: "Ce contenu n'est pas disponible pour le moment.", previous: 'Précédent', next: 'Suivant' },
    it: { months: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'], unavailable: 'Questo contenuto non è disponibile al momento.', previous: 'Precedente', next: 'Successivo' },
    ja: { months: numbered('月'), unavailable: 'このコンテンツは現在利用できません。', previous: '前へ', next: '次へ' },
    ko: { months: numbered('월'), unavailable: '이 콘텐츠를 지금은 사용할 수 없습니다.', previous: '이전', next: '다음' },
    pt: { months: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'], unavailable: 'Este conteúdo não está disponível agora.', previous: 'Anterior', next: 'Seguinte' },
    ro: { months: ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'], unavailable: 'Acest conținut nu este disponibil acum.', previous: 'Înapoi', next: 'Înainte' },
    ru: { months: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'], unavailable: 'Этот контент сейчас недоступен.', previous: 'Назад', next: 'Вперёд' },
    zh: { months: ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'], unavailable: '该内容暂时无法使用。', previous: '上一页', next: '下一页' },
};

export function siteTexts(language: string): Texts {
    const primary = String(language ?? '').split('-')[0].toLowerCase();
    return Object.prototype.hasOwnProperty.call(TEXTS, primary) ? TEXTS[primary] : TEXTS.en;
}
