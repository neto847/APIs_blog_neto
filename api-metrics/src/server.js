import { app } from './app.js';
import { config } from '@blog/shared/config.js';

app.listen(config.port, config.host, () => console.log(`API métricas escuchando en http://localhost:${config.port}`));
