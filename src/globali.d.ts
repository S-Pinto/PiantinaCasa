/* Nomi che il browser non conosce ma che la piantina usa: le API degli artifact di Claude
   (quando la piantina gira dentro Claude) e navigator.standalone di Safari su iPhone. */
interface Window { claude?: { use(name: string): Promise<any> }; __piantina?: any }
interface Navigator { standalone?: boolean }
