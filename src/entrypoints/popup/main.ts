import { send } from '@/messaging/bus';
import type { StartCaptureMessage } from '@/messaging/types';

console.log('[CoffeeShot] popup carregado');

// Prova do checkpoint 2: popup manda um comando real do contrato e o
// background loga o recebimento. O modo "viewport" ainda não dispara
// nenhuma captura de verdade (capture-controller vem no checkpoint 4).
const fakeCommand: StartCaptureMessage = { v: 1, type: 'start-capture', mode: 'viewport' };
send(fakeCommand);
