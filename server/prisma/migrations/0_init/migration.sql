-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "languages" (
    "language_code" TEXT NOT NULL,
    "language_name" TEXT NOT NULL,

    CONSTRAINT "languages_pkey" PRIMARY KEY ("language_code")
);

-- CreateTable
CREATE TABLE "roles" (
    "role_id" SERIAL NOT NULL,
    "role_name" TEXT NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("role_id")
);

-- CreateTable
CREATE TABLE "users" (
    "user_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "full_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "language_code" TEXT NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" INTEGER NOT NULL,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateTable
CREATE TABLE "specializations" (
    "specialization_id" SERIAL NOT NULL,
    "specialization_name" TEXT NOT NULL,

    CONSTRAINT "specializations_pkey" PRIMARY KEY ("specialization_id")
);

-- CreateTable
CREATE TABLE "experts" (
    "expert_id" SERIAL NOT NULL,
    "user_id" UUID NOT NULL,
    "bar_council_id" TEXT NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'PENDING',
    "is_available" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "experts_pkey" PRIMARY KEY ("expert_id")
);

-- CreateTable
CREATE TABLE "expert_specializations" (
    "expert_id" INTEGER NOT NULL,
    "specialization_id" INTEGER NOT NULL,

    CONSTRAINT "expert_specializations_pkey" PRIMARY KEY ("expert_id","specialization_id")
);

-- CreateTable
CREATE TABLE "expert_languages" (
    "expert_id" INTEGER NOT NULL,
    "language_code" TEXT NOT NULL,

    CONSTRAINT "expert_languages_pkey" PRIMARY KEY ("expert_id","language_code")
);

-- CreateTable
CREATE TABLE "acts" (
    "act_id" SERIAL NOT NULL,
    "act_name" TEXT NOT NULL,
    "act_year" INTEGER NOT NULL,

    CONSTRAINT "acts_pkey" PRIMARY KEY ("act_id")
);

-- CreateTable
CREATE TABLE "act_sections" (
    "section_id" SERIAL NOT NULL,
    "act_id" INTEGER NOT NULL,
    "section_no" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "last_reviewed" DATE NOT NULL,

    CONSTRAINT "act_sections_pkey" PRIMARY KEY ("section_id")
);

-- CreateTable
CREATE TABLE "clauses" (
    "clause_id" SERIAL NOT NULL,
    "clause_code" TEXT NOT NULL,

    CONSTRAINT "clauses_pkey" PRIMARY KEY ("clause_id")
);

-- CreateTable
CREATE TABLE "clause_texts" (
    "clause_id" INTEGER NOT NULL,
    "language_code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "legal_text" TEXT NOT NULL,
    "plain_text" TEXT NOT NULL,

    CONSTRAINT "clause_texts_pkey" PRIMARY KEY ("clause_id","language_code")
);

-- CreateTable
CREATE TABLE "clause_sources" (
    "clause_id" INTEGER NOT NULL,
    "section_id" INTEGER NOT NULL,

    CONSTRAINT "clause_sources_pkey" PRIMARY KEY ("clause_id","section_id")
);

-- CreateTable
CREATE TABLE "states" (
    "state_code" TEXT NOT NULL,
    "state_name" TEXT NOT NULL,

    CONSTRAINT "states_pkey" PRIMARY KEY ("state_code")
);

-- CreateTable
CREATE TABLE "document_types" (
    "document_type_id" SERIAL NOT NULL,
    "type_name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "specialization_id" INTEGER NOT NULL,

    CONSTRAINT "document_types_pkey" PRIMARY KEY ("document_type_id")
);

-- CreateTable
CREATE TABLE "templates" (
    "template_id" SERIAL NOT NULL,
    "document_type_id" INTEGER NOT NULL,
    "version_no" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "templates_pkey" PRIMARY KEY ("template_id")
);

-- CreateTable
CREATE TABLE "template_reviews" (
    "review_id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "expert_id" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "comments" TEXT,
    "reviewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "template_reviews_pkey" PRIMARY KEY ("review_id")
);

-- CreateTable
CREATE TABLE "template_states" (
    "template_id" INTEGER NOT NULL,
    "state_code" TEXT NOT NULL,

    CONSTRAINT "template_states_pkey" PRIMARY KEY ("template_id","state_code")
);

-- CreateTable
CREATE TABLE "template_clauses" (
    "template_id" INTEGER NOT NULL,
    "clause_id" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "is_optional" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "template_clauses_pkey" PRIMARY KEY ("template_id","clause_id")
);

-- CreateTable
CREATE TABLE "template_fields" (
    "field_id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "field_key" TEXT NOT NULL,
    "data_type" TEXT NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL,

    CONSTRAINT "template_fields_pkey" PRIMARY KEY ("field_id")
);

-- CreateTable
CREATE TABLE "field_labels" (
    "field_id" INTEGER NOT NULL,
    "language_code" TEXT NOT NULL,
    "label_plain" TEXT NOT NULL,
    "help_text" TEXT,

    CONSTRAINT "field_labels_pkey" PRIMARY KEY ("field_id","language_code")
);

-- CreateTable
CREATE TABLE "drafts" (
    "draft_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "template_id" INTEGER NOT NULL,
    "language_code" TEXT NOT NULL DEFAULT 'en',
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drafts_pkey" PRIMARY KEY ("draft_id")
);

-- CreateTable
CREATE TABLE "draft_field_values" (
    "draft_id" UUID NOT NULL,
    "field_id" INTEGER NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "draft_field_values_pkey" PRIMARY KEY ("draft_id","field_id")
);

-- CreateTable
CREATE TABLE "draft_clauses" (
    "draft_id" UUID NOT NULL,
    "clause_id" INTEGER NOT NULL,
    "is_included" BOOLEAN NOT NULL,
    "custom_text" TEXT,

    CONSTRAINT "draft_clauses_pkey" PRIMARY KEY ("draft_id","clause_id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "version_id" SERIAL NOT NULL,
    "draft_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("version_id")
);

-- CreateTable
CREATE TABLE "document_files" (
    "version_id" INTEGER NOT NULL,
    "file_format" TEXT NOT NULL,
    "file_url" TEXT NOT NULL,

    CONSTRAINT "document_files_pkey" PRIMARY KEY ("version_id","file_format")
);

-- CreateTable
CREATE TABLE "consultations" (
    "consultation_id" SERIAL NOT NULL,
    "draft_id" UUID NOT NULL,
    "expert_id" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consultations_pkey" PRIMARY KEY ("consultation_id")
);

-- CreateTable
CREATE TABLE "consultation_messages" (
    "message_id" SERIAL NOT NULL,
    "consultation_id" INTEGER NOT NULL,
    "sender_user_id" UUID NOT NULL,
    "message_text" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consultation_messages_pkey" PRIMARY KEY ("message_id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "audit_id" SERIAL NOT NULL,
    "user_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("audit_id")
);

-- CreateTable
CREATE TABLE "student_profiles" (
    "student_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "university" TEXT NOT NULL,
    "degree" TEXT NOT NULL,
    "academic_year" INTEGER NOT NULL,
    "verification_status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "expertise" TEXT[] DEFAULT ARRAY['Contracts', 'Freelance Agreements']::TEXT[],
    "completed_reviews" INTEGER NOT NULL DEFAULT 0,
    "rating" DOUBLE PRECISION DEFAULT 5.0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_profiles_pkey" PRIMARY KEY ("student_id")
);

-- CreateTable
CREATE TABLE "review_requests" (
    "request_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_id" UUID NOT NULL,
    "student_id" UUID,
    "draft_id" UUID,
    "document_title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "description" TEXT NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requested_completion_at" TIMESTAMPTZ(6),

    CONSTRAINT "review_requests_pkey" PRIMARY KEY ("request_id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "review_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "request_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rating" INTEGER NOT NULL DEFAULT 5,
    "turnaround_hours" INTEGER NOT NULL DEFAULT 24,
    "summary" TEXT NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("review_id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "notification_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("notification_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "languages_language_name_key" ON "languages"("language_name");

-- CreateIndex
CREATE UNIQUE INDEX "roles_role_name_key" ON "roles"("role_name");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "specializations_specialization_name_key" ON "specializations"("specialization_name");

-- CreateIndex
CREATE UNIQUE INDEX "experts_user_id_key" ON "experts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "experts_bar_council_id_key" ON "experts"("bar_council_id");

-- CreateIndex
CREATE UNIQUE INDEX "acts_act_name_act_year_key" ON "acts"("act_name", "act_year");

-- CreateIndex
CREATE UNIQUE INDEX "act_sections_act_id_section_no_key" ON "act_sections"("act_id", "section_no");

-- CreateIndex
CREATE UNIQUE INDEX "clauses_clause_code_key" ON "clauses"("clause_code");

-- CreateIndex
CREATE UNIQUE INDEX "states_state_name_key" ON "states"("state_name");

-- CreateIndex
CREATE UNIQUE INDEX "document_types_type_name_key" ON "document_types"("type_name");

-- CreateIndex
CREATE UNIQUE INDEX "templates_document_type_id_version_no_key" ON "templates"("document_type_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "template_clauses_template_id_position_key" ON "template_clauses"("template_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "template_fields_template_id_field_key_key" ON "template_fields"("template_id", "field_key");

-- CreateIndex
CREATE UNIQUE INDEX "template_fields_template_id_display_order_key" ON "template_fields"("template_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_draft_id_version_no_key" ON "document_versions"("draft_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "document_files_file_url_key" ON "document_files"("file_url");

-- CreateIndex
CREATE UNIQUE INDEX "student_profiles_user_id_key" ON "student_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_request_id_key" ON "reviews"("request_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_language_code_fkey" FOREIGN KEY ("language_code") REFERENCES "languages"("language_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("role_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experts" ADD CONSTRAINT "experts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expert_specializations" ADD CONSTRAINT "expert_specializations_expert_id_fkey" FOREIGN KEY ("expert_id") REFERENCES "experts"("expert_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expert_specializations" ADD CONSTRAINT "expert_specializations_specialization_id_fkey" FOREIGN KEY ("specialization_id") REFERENCES "specializations"("specialization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expert_languages" ADD CONSTRAINT "expert_languages_expert_id_fkey" FOREIGN KEY ("expert_id") REFERENCES "experts"("expert_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expert_languages" ADD CONSTRAINT "expert_languages_language_code_fkey" FOREIGN KEY ("language_code") REFERENCES "languages"("language_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "act_sections" ADD CONSTRAINT "act_sections_act_id_fkey" FOREIGN KEY ("act_id") REFERENCES "acts"("act_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clause_texts" ADD CONSTRAINT "clause_texts_clause_id_fkey" FOREIGN KEY ("clause_id") REFERENCES "clauses"("clause_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clause_texts" ADD CONSTRAINT "clause_texts_language_code_fkey" FOREIGN KEY ("language_code") REFERENCES "languages"("language_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clause_sources" ADD CONSTRAINT "clause_sources_clause_id_fkey" FOREIGN KEY ("clause_id") REFERENCES "clauses"("clause_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clause_sources" ADD CONSTRAINT "clause_sources_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "act_sections"("section_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_specialization_id_fkey" FOREIGN KEY ("specialization_id") REFERENCES "specializations"("specialization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "templates" ADD CONSTRAINT "templates_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "document_types"("document_type_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_reviews" ADD CONSTRAINT "template_reviews_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_reviews" ADD CONSTRAINT "template_reviews_expert_id_fkey" FOREIGN KEY ("expert_id") REFERENCES "experts"("expert_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_states" ADD CONSTRAINT "template_states_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_states" ADD CONSTRAINT "template_states_state_code_fkey" FOREIGN KEY ("state_code") REFERENCES "states"("state_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_clauses" ADD CONSTRAINT "template_clauses_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_clauses" ADD CONSTRAINT "template_clauses_clause_id_fkey" FOREIGN KEY ("clause_id") REFERENCES "clauses"("clause_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_fields" ADD CONSTRAINT "template_fields_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_labels" ADD CONSTRAINT "field_labels_field_id_fkey" FOREIGN KEY ("field_id") REFERENCES "template_fields"("field_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_labels" ADD CONSTRAINT "field_labels_language_code_fkey" FOREIGN KEY ("language_code") REFERENCES "languages"("language_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_language_code_fkey" FOREIGN KEY ("language_code") REFERENCES "languages"("language_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_field_values" ADD CONSTRAINT "draft_field_values_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "drafts"("draft_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_field_values" ADD CONSTRAINT "draft_field_values_field_id_fkey" FOREIGN KEY ("field_id") REFERENCES "template_fields"("field_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_clauses" ADD CONSTRAINT "draft_clauses_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "drafts"("draft_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_clauses" ADD CONSTRAINT "draft_clauses_clause_id_fkey" FOREIGN KEY ("clause_id") REFERENCES "clauses"("clause_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "drafts"("draft_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_files" ADD CONSTRAINT "document_files_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "document_versions"("version_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "drafts"("draft_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_expert_id_fkey" FOREIGN KEY ("expert_id") REFERENCES "experts"("expert_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_messages" ADD CONSTRAINT "consultation_messages_consultation_id_fkey" FOREIGN KEY ("consultation_id") REFERENCES "consultations"("consultation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_messages" ADD CONSTRAINT "consultation_messages_sender_user_id_fkey" FOREIGN KEY ("sender_user_id") REFERENCES "users"("user_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_profiles" ADD CONSTRAINT "student_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("student_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "drafts"("draft_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "review_requests"("request_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("student_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

