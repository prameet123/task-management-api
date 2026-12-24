--
-- PostgreSQL database dump
--

\restrict OvqBbQuU7bE3Z2X1QycqAFMXxHUrbCpzijR2vMlQfr919CUA4EdGAJCy4X4y7Ob

-- Dumped from database version 17.12 (Debian 17.12-1.pgdg13+1)
-- Dumped by pg_dump version 17.12 (Debian 17.12-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: AuditAction; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."AuditAction" AS ENUM (
    'TASK_CREATED',
    'TASK_UPDATED',
    'TASK_DELETED'
);


ALTER TYPE public."AuditAction" OWNER TO postgres;

--
-- Name: Role; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."Role" AS ENUM (
    'USER',
    'ADMIN'
);


ALTER TYPE public."Role" OWNER TO postgres;

--
-- Name: TaskStatus; Type: TYPE; Schema: public; Owner: postgres
--

CREATE TYPE public."TaskStatus" AS ENUM (
    'PENDING',
    'IN_PROGRESS',
    'COMPLETED'
);


ALTER TYPE public."TaskStatus" OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: AuditLog; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public."AuditLog" (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    "taskId" integer,
    action public."AuditAction" NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."AuditLog" OWNER TO postgres;

--
-- Name: AuditLog_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public."AuditLog_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public."AuditLog_id_seq" OWNER TO postgres;

--
-- Name: AuditLog_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public."AuditLog_id_seq" OWNED BY public."AuditLog".id;


--
-- Name: Session; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public."Session" (
    id text NOT NULL,
    "userId" integer NOT NULL,
    "tokenHash" text,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    "revokedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE public."Session" OWNER TO postgres;

--
-- Name: Task; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public."Task" (
    id integer NOT NULL,
    title text NOT NULL,
    status public."TaskStatus" DEFAULT 'PENDING'::public."TaskStatus" NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "userId" integer
);


ALTER TABLE public."Task" OWNER TO postgres;

--
-- Name: Task_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public."Task_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public."Task_id_seq" OWNER TO postgres;

--
-- Name: Task_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public."Task_id_seq" OWNED BY public."Task".id;


--
-- Name: User; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public."User" (
    id integer NOT NULL,
    email text NOT NULL,
    password text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    role public."Role" DEFAULT 'USER'::public."Role" NOT NULL
);


ALTER TABLE public."User" OWNER TO postgres;

--
-- Name: User_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public."User_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public."User_id_seq" OWNER TO postgres;

--
-- Name: User_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public."User_id_seq" OWNED BY public."User".id;


--
-- Name: _prisma_migrations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


ALTER TABLE public._prisma_migrations OWNER TO postgres;

--
-- Name: AuditLog id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."AuditLog" ALTER COLUMN id SET DEFAULT nextval('public."AuditLog_id_seq"'::regclass);


--
-- Name: Task id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."Task" ALTER COLUMN id SET DEFAULT nextval('public."Task_id_seq"'::regclass);


--
-- Name: User id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."User" ALTER COLUMN id SET DEFAULT nextval('public."User_id_seq"'::regclass);


--
-- Data for Name: AuditLog; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."AuditLog" (id, "userId", "taskId", action, "createdAt") FROM stdin;
1	2	5	TASK_CREATED	2026-11-26 09:51:35.053
2	2	5	TASK_UPDATED	2026-11-26 10:06:20.969
3	4	6	TASK_CREATED	2026-11-30 03:25:37.488
4	4	6	TASK_UPDATED	2026-11-30 06:40:31.037
5	4	6	TASK_UPDATED	2026-12-01 10:24:18.068
6	4	6	TASK_UPDATED	2026-12-01 10:28:56.537
7	4	7	TASK_CREATED	2026-12-01 12:11:48.77
8	4	\N	TASK_CREATED	2026-12-01 12:14:48.333
9	4	\N	TASK_DELETED	2026-12-01 12:24:53.407
10	4	\N	TASK_CREATED	2026-12-01 12:27:12.999
11	4	\N	TASK_DELETED	2026-12-01 12:28:00.751
\.


--
-- Data for Name: Session; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."Session" (id, "userId", "tokenHash", "expiresAt", "revokedAt", "createdAt") FROM stdin;
1b7f5ae0-f03f-45f8-a492-89d6e68e87cd	2	4e2090c8539d17c064d8cd923a8efde487e98be3c075a093a69c0f4b34082ff6	2026-12-06 05:15:03.47	2026-11-29 05:15:14.429	2026-11-29 05:15:03.481
0e738c7e-adaf-4369-a625-f632a2bf8184	2	5ea0c25e1de03f57237b834749c568c1a3937a0759a9345444726801566e48d5	2026-12-06 05:14:05.008	2026-11-29 05:19:11.992	2026-11-29 04:55:38.812
a86851ed-557b-4e5f-ada6-2a7c319781fb	2	1e31725535ab0adcf32512acd83f116bbc141ae9599cfd38e7fca6138c5e8d46	2026-12-06 05:19:02.748	2026-11-29 05:19:11.992	2026-11-29 05:19:02.768
8260228c-6622-45cc-bffe-113d2094ebbf	2	b33b092700602dbf2665bd970b150c685e8cb199f6dfd56e327d41a91bd8eb0e	2026-12-06 07:22:54.376	2026-11-29 07:23:09.131	2026-11-29 07:22:54.391
6ad5f178-c282-4fd2-8b51-26ca150b9031	2	a4faa7959978115433f2fd8ed2822059e4febba2a1c73decdbdd6fadc968d8d2	2026-12-06 07:30:47.496	\N	2026-11-29 07:30:47.514
1be0e938-bf9d-4eb3-a428-d9267b77bbff	2	5e7edc728a8441e4d1cb8b8fa2834610c9eb1eb09fa779430b8340f691253249	2026-12-06 07:30:49.136	\N	2026-11-29 07:30:49.137
89b3f26b-57c6-4914-a1d9-3d361d55407d	4	763abeef9e0c8fb5c3b369c48c012fa8789743354649355bd4a57e4934beb351	2026-12-07 02:22:15.584	\N	2026-11-30 02:22:15.6
c743367b-9df2-4e26-b70c-a70cc7ca8a15	4	ff878a4d31b480fd934a302c71ae94c11ef92e640826898486d42cee00298452	2026-12-07 02:51:24.326	\N	2026-11-30 02:51:24.344
6bf458c4-8963-4dc9-a1cc-06322fe1a569	4	dc0b355296d068076af6ac75a0731f3d4bf726fd928ab41801c63b6a0c1e3db9	2026-12-07 03:25:08.105	\N	2026-11-30 03:25:08.129
8cf326a8-7c6e-4e23-9448-6302835e2a80	4	ddce5c61e7f50743c3daf78269eb100d6613f8abbd7de8d317bf8d52b8dbcbee	2026-12-07 06:38:01.223	\N	2026-11-30 06:38:01.242
4b4b894d-691c-4c25-a295-3a53a496a31e	4	80159af2158ff0b6cbdfa77c7b1ebae7a35ac9051b6d6fa42111c631b1a53314	2026-12-08 10:14:53.829	\N	2026-12-01 10:14:53.848
2d9b4602-5fc7-4c34-8039-83ad950789fa	4	e31b64c23461044d0f9e382f4cb32223e3945e5afa4090726cd70dc997953438	2026-12-08 12:11:05.458	\N	2026-12-01 12:11:05.471
cb25b58c-26d1-4d1e-8504-a6d668b044fc	4	8562e1c9ef55c46013940de7563339306918537469fc8c5312e219f760c42ad3	2026-12-08 12:24:23.082	\N	2026-12-01 12:24:23.082
\.


--
-- Data for Name: Task; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."Task" (id, title, status, version, "createdAt", "updatedAt", "userId") FROM stdin;
1	test	PENDING	1	2026-11-22 17:37:30.372	2026-11-22 17:37:30.372	\N
3	test	PENDING	1	2026-11-23 11:43:46.542	2026-11-23 11:43:46.542	2
4	interview preparetion	IN_PROGRESS	1	2026-11-26 07:46:05.775	2026-11-26 07:46:05.775	2
5	Learn NestJs	PENDING	2	2026-11-26 09:51:35.037	2026-11-26 10:06:20.95	2
6	Redis cache invalidation test	COMPLETED	4	2026-11-30 03:25:37.474	2026-12-01 10:28:56.522	4
7	Redis	PENDING	1	2026-12-01 12:11:48.747	2026-12-01 12:11:48.747	4
\.


--
-- Data for Name: User; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public."User" (id, email, password, "createdAt", "updatedAt", role) FROM stdin;
1	prameet555@yahoo.com	$2b$12$sQfe9l8z.1QL0Y7iCypfEuRcv.BzeOfzOQCazPJAleLiXyB6wR5Ie	2026-11-22 16:01:37.652	2026-11-22 16:01:37.652	ADMIN
2	an@yahoo.com	$2b$12$mIRihKGCJAfYPCoSa4r0A.AvpeNaps5MlZVQFD6yt2LKmkbhU1wsq	2026-11-23 11:10:33.103	2026-11-23 11:10:33.103	USER
3	an3@yahoo.com	$2b$12$fvw7kDdV3l4ylqy0wMpj5einG2bCT67wRNdFC/fKs1oA9RZMk85Fa	2026-11-29 12:16:41.302	2026-11-29 12:16:41.302	USER
4	john@example.com	$2b$12$3jzwdndY6.cx7JyfG89uw.vIO6tPHaF53szT/5g5neWqgeFF/cWfu	2026-11-30 02:21:55.37	2026-11-30 02:21:55.37	ADMIN
\.


--
-- Data for Name: _prisma_migrations; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public._prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count) FROM stdin;
c70f71a7-09c2-4155-a54e-06007917cc22	df08f0069bd4c7b039523dd9f7a398ccf9b42393ef51db6f08294b12673a999f	2026-11-21 16:14:00.432348+00	20261121161400_init	\N	\N	2026-11-21 16:14:00.408915+00	1
90ac3799-dd16-4d56-a722-4ebcaae60d97	9485cac8ba26c7146bd41ce1558dc73b792f13e587fb645925185606238bdb4d	2026-11-22 11:09:39.719707+00	20261122110939_add_user_auth	\N	\N	2026-11-22 11:09:39.679798+00	1
14781bab-a8f9-4035-a764-393eb1d6e0f2	cb45cb55086753d93cd9e5c07ff83091f2f955a54751b337a2b6835635d7d353	2026-11-22 17:32:04.891463+00	20261122173204_add_user_task_relation	\N	\N	2026-11-22 17:32:04.817792+00	1
4ff0c629-5a51-4519-b1a0-6a878d2dfe17	802f29aaa4a40f58f02b8d7e7ff51f0d3d200901059efe04cd425787d26c0598	2026-11-23 10:07:05.656341+00	20261123100705_add_user_role	\N	\N	2026-11-23 10:07:05.634693+00	1
095045ab-52b1-48e9-877d-d5aed8cbf891	9e6eff30c4d1ad9f2c24ea64eee15ba4a266feda84006cc4f84492d84dccb203	2026-11-26 08:35:45.19748+00	20261126090000_add_task_title_trgm_index		\N	2026-11-26 08:35:45.19748+00	0
5ac11d99-e330-4deb-b94f-69bd07ed469b	1acff1efc0b45e5032be24256d77d3818eb4a8ccbcb7c78ad903a1a0c21b7c26	2026-11-26 08:36:08.946297+00	20261126083608_add_audit_logs	\N	\N	2026-11-26 08:36:08.918282+00	1
507e082b-72b8-42f6-a3fd-a82e95d4d04a	56a1e28ccbbc2eeb814c4e161dbb11e5eaa08f1dd9b3f96d4e7d3c8e163c22d3	2026-11-27 12:11:00.968827+00	20261127121100_add_refresh_token_sessions	\N	\N	2026-11-27 12:11:00.92109+00	1
ca5fc7a7-7494-45a2-8cef-119a93eb0f7a	db52bfb721953efc7e0ca6a948fd97c08b35e5dacd87b49fb6e3a60b063765af	2026-11-29 07:04:09.194784+00	20261129070409_make_session_token_hash_optional	\N	\N	2026-11-29 07:04:09.176986+00	1
\.


--
-- Name: AuditLog_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public."AuditLog_id_seq"', 11, true);


--
-- Name: Task_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public."Task_id_seq"', 9, true);


--
-- Name: User_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public."User_id_seq"', 4, true);


--
-- Name: AuditLog AuditLog_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."AuditLog"
    ADD CONSTRAINT "AuditLog_pkey" PRIMARY KEY (id);


--
-- Name: Session Session_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."Session"
    ADD CONSTRAINT "Session_pkey" PRIMARY KEY (id);


--
-- Name: Task Task_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."Task"
    ADD CONSTRAINT "Task_pkey" PRIMARY KEY (id);


--
-- Name: User User_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: Session_tokenHash_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX "Session_tokenHash_key" ON public."Session" USING btree ("tokenHash");


--
-- Name: Session_userId_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX "Session_userId_idx" ON public."Session" USING btree ("userId");


--
-- Name: User_email_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX "User_email_key" ON public."User" USING btree (email);


--
-- Name: task_title_trgm_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX task_title_trgm_idx ON public."Task" USING gin (title public.gin_trgm_ops);


--
-- Name: AuditLog AuditLog_taskId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."AuditLog"
    ADD CONSTRAINT "AuditLog_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES public."Task"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Session Session_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."Session"
    ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Task Task_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public."Task"
    ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--

\unrestrict OvqBbQuU7bE3Z2X1QycqAFMXxHUrbCpzijR2vMlQfr919CUA4EdGAJCy4X4y7Ob

