-- Esquema de blog_neto (MySQL 8, utf8mb4)

-- Administrador único
CREATE TABLE IF NOT EXISTS admin (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,  -- sube al cambiar la contraseña: cierra otras sesiones
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Artículos
CREATE TABLE IF NOT EXISTS posts (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title        VARCHAR(200) NOT NULL,
  slug         VARCHAR(220) NOT NULL UNIQUE,
  excerpt      VARCHAR(500) NOT NULL DEFAULT '',
  cover_url    VARCHAR(500) NOT NULL DEFAULT '',
  content_md   MEDIUMTEXT NOT NULL,
  status       ENUM('draft','published') NOT NULL DEFAULT 'draft',
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  published_at DATETIME NULL,
  INDEX idx_posts_status_published (status, published_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tags (
  id   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS post_tags (
  post_id INT UNSIGNED NOT NULL,
  tag_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (post_id, tag_id),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id)  REFERENCES tags(id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Portafolio: perfil (una sola fila, id = 1)
CREATE TABLE IF NOT EXISTS profile (
  id         TINYINT UNSIGNED PRIMARY KEY,
  name       VARCHAR(120) NOT NULL DEFAULT '',
  headline   VARCHAR(200) NOT NULL DEFAULT '',
  bio        TEXT NOT NULL,
  github_url   VARCHAR(255) NOT NULL DEFAULT '',
  linkedin_url VARCHAR(255) NOT NULL DEFAULT '',
  email_public VARCHAR(255) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO profile (id, name, headline, bio) VALUES (1, 'Tu nombre', 'Desarrollador de software', 'Cuéntanos sobre ti.');

CREATE TABLE IF NOT EXISTS projects (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  repo_url    VARCHAR(255) NOT NULL DEFAULT '',
  demo_url    VARCHAR(255) NOT NULL DEFAULT '',
  tech        JSON NOT NULL,
  image_url   VARCHAR(500) NOT NULL DEFAULT '',
  featured    TINYINT(1) NOT NULL DEFAULT 0,
  status      ENUM('in_progress','done','paused') NOT NULL DEFAULT 'done',
  sort_order  INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Carrera: experiencia, formación, cursos y certificaciones
CREATE TABLE IF NOT EXISTS career (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kind           ENUM('experience','education','course','certification') NOT NULL DEFAULT 'experience',
  title          VARCHAR(200) NOT NULL,
  institution    VARCHAR(200) NOT NULL DEFAULT '',
  start_date     VARCHAR(20) NOT NULL DEFAULT '',
  end_date       VARCHAR(20) NOT NULL DEFAULT '',
  description    TEXT NOT NULL,
  credential_url VARCHAR(500) NOT NULL DEFAULT '',
  sort_order     INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Ajustes del sitio (clave/valor)
CREATE TABLE IF NOT EXISTS settings (
  name  VARCHAR(50) PRIMARY KEY,
  value TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS experience (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  company     VARCHAR(150) NOT NULL,
  role        VARCHAR(150) NOT NULL,
  start_date  VARCHAR(20) NOT NULL,
  end_date    VARCHAR(20) NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Analíticas (todas las fechas en UTC)
CREATE TABLE IF NOT EXISTS visits (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_id    CHAR(32) NOT NULL UNIQUE,      -- token aleatorio que recibe el navegador
  visited_at   DATETIME NOT NULL,
  path         VARCHAR(255) NOT NULL,
  visitor_hash CHAR(64) NOT NULL,             -- sha256(ip+ua+sal diaria): nunca guardamos la IP
  referrer     VARCHAR(255) NOT NULL DEFAULT '',
  device_type  VARCHAR(20) NOT NULL DEFAULT 'desktop',
  browser      VARCHAR(30) NOT NULL DEFAULT 'otro',
  os           VARCHAR(30) NOT NULL DEFAULT 'otro',
  user_agent   VARCHAR(255) NOT NULL DEFAULT '',
  duration_ms  INT UNSIGNED NULL,
  INDEX idx_visits_at (visited_at),
  INDEX idx_visits_path_at (path, visited_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS events (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  visit_id   BIGINT UNSIGNED NOT NULL,
  type       VARCHAR(50) NOT NULL,
  meta       VARCHAR(255) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL,
  INDEX idx_events_type (type, created_at),
  FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Imágenes subidas desde el editor (se guardan en la BD: así viajan con los respaldos de la base)
CREATE TABLE IF NOT EXISTS media (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(255) NOT NULL DEFAULT '',
  mime       VARCHAR(50) NOT NULL,
  data       MEDIUMBLOB NOT NULL,
  size       INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- API v1 (plantillas y documentos por bloques). Independiente de las tablas anteriores.
CREATE TABLE IF NOT EXISTS templates (
  template_id          CHAR(36) PRIMARY KEY,
  name                 VARCHAR(100) NOT NULL UNIQUE,
  target_type          VARCHAR(30) NOT NULL,
  is_default           TINYINT(1) NOT NULL DEFAULT 0,
  allow_published_edit TINYINT(1) NOT NULL DEFAULT 0,
  metadata_contract    JSON NOT NULL,
  layout_structure     JSON NOT NULL,
  created_at           DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- template_id sin clave foránea: un documento publicado conserva su copia aunque se borre la plantilla
CREATE TABLE IF NOT EXISTS documents (
  document_id     CHAR(36) PRIMARY KEY,
  slug            VARCHAR(200) NOT NULL UNIQUE,
  title           VARCHAR(200) NOT NULL,
  content_type    VARCHAR(30) NOT NULL,
  status          ENUM('BORRADOR','EN_REVISION','PUBLICADO','ARCHIVADO') NOT NULL DEFAULT 'BORRADOR',
  template_id     CHAR(36) NOT NULL,
  frozen_template JSON NULL,
  metadata_values JSON NOT NULL,
  canvas_blocks   JSON NOT NULL,
  updated_at      DATETIME NOT NULL,
  published_at    DATETIME NULL,
  INDEX idx_documents_template (template_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idem_key     VARCHAR(100) NOT NULL,
  route        VARCHAR(150) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  status       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  response     JSON NULL,
  created_at   DATETIME NOT NULL,
  PRIMARY KEY (idem_key, route)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
