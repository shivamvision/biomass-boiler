import { defineStrings } from '@/i18n';

export const common = defineStrings({
  en: {
    // tabs
    tabHome: 'Home',
    tabDiagnose: 'Diagnose',
    tabAddIssue: 'Add Issue',
    tabDocuments: 'Documents',
    tabProfile: 'Profile',

    // actions
    viewAll: 'View All',
    cancel: 'Cancel',
    save: 'Save',
    saveChanges: 'Save changes',
    delete: 'Delete',
    remove: 'Remove',
    retry: 'Try again',
    close: 'Close',
    back: 'Back',
    continue: 'Continue',
    search: 'Search',
    filter: 'Filter',
    refresh: 'Refresh',
    edit: 'Edit',
    done: 'Done',
    open: 'Open',
    share: 'Share',
    loading: 'Loading…',

    // states
    offlineBanner: 'Offline — showing saved manuals and cached data',
    needsConnection: 'Needs a connection',
    loadError: "Couldn't load this",
    genericError: 'Something went wrong',
    networkError: "Can't reach the server. Check your connection.",
    empty: 'Nothing here yet',

    // time
    justNow: 'just now',
    minutesAgo: '{n} min ago',
    hoursAgo: '{n}h ago',
    daysAgo: '{n}d ago',
    viewed: 'Viewed {when}',
    updated: 'Updated {date}',

    // issue status / priority
    status_open: 'Open',
    status_in_progress: 'In progress',
    status_resolved: 'Resolved',
    status_closed: 'Closed',
    priority_low: 'Low',
    priority_medium: 'Medium',
    priority_high: 'High',
    priority_critical: 'Critical',

    // document categories
    // Category names themselves come from the API (the administrator's wording).
    category_all: 'All Documents',

    // boiler features
    feature_high_efficiency: 'High Efficiency',
    feature_automatic_operation: 'Automatic Operation',
    feature_low_emissions: 'Low Emissions',
    feature_condensing_technology: 'Condensing Technology',
    feature_compact_design: 'Compact Design',
    feature_remote_monitoring: 'Remote Monitoring',
    feature_multi_fuel: 'Multi-Fuel',
    feature_quiet_operation: 'Quiet Operation',
    outputRange: 'Output Range',
    forModels: 'For models: {models}',
    forModel: 'For model: {models}',
    forAllModels: 'For all HERZ boiler models',

    // roles
    role_admin: 'Administrator',
    role_user: 'Technician',
  },
  it: {
    tabHome: 'Home',
    tabDiagnose: 'Diagnosi',
    tabAddIssue: 'Segnala',
    tabDocuments: 'Documenti',
    tabProfile: 'Profilo',

    viewAll: 'Vedi tutto',
    cancel: 'Annulla',
    save: 'Salva',
    saveChanges: 'Salva modifiche',
    delete: 'Elimina',
    remove: 'Rimuovi',
    retry: 'Riprova',
    close: 'Chiudi',
    back: 'Indietro',
    continue: 'Continua',
    search: 'Cerca',
    filter: 'Filtri',
    refresh: 'Aggiorna',
    edit: 'Modifica',
    done: 'Fatto',
    open: 'Apri',
    share: 'Condividi',
    loading: 'Caricamento…',

    offlineBanner: 'Offline — manuali salvati e dati in cache',
    needsConnection: 'Richiede connessione',
    loadError: 'Impossibile caricare',
    genericError: 'Si è verificato un errore',
    networkError: 'Server non raggiungibile. Controlla la connessione.',
    empty: 'Ancora nulla qui',

    justNow: 'adesso',
    minutesAgo: '{n} min fa',
    hoursAgo: '{n} h fa',
    daysAgo: '{n} g fa',
    viewed: 'Visto {when}',
    updated: 'Aggiornato {date}',

    status_open: 'Aperto',
    status_in_progress: 'In lavorazione',
    status_resolved: 'Risolto',
    status_closed: 'Chiuso',
    priority_low: 'Bassa',
    priority_medium: 'Media',
    priority_high: 'Alta',
    priority_critical: 'Critica',

    category_all: 'Tutti i documenti',

    feature_high_efficiency: 'Alta efficienza',
    feature_automatic_operation: 'Funzionamento automatico',
    feature_low_emissions: 'Basse emissioni',
    feature_condensing_technology: 'Tecnologia a condensazione',
    feature_compact_design: 'Design compatto',
    feature_remote_monitoring: 'Monitoraggio remoto',
    feature_multi_fuel: 'Multi-combustibile',
    feature_quiet_operation: 'Funzionamento silenzioso',
    outputRange: 'Potenza',
    forModels: 'Per i modelli: {models}',
    forModel: 'Per il modello: {models}',
    forAllModels: 'Per tutti i modelli HERZ',

    role_admin: 'Amministratore',
    role_user: 'Tecnico',
  },
});
