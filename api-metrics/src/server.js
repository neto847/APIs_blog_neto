import { app } from './app.js';
import { config } from '@blog/shared/config.js';

app.listen(config.port, () => console.log(`API métricas escuchando en http://localhost:${config.port}`));
