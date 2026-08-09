export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          account_code: string
          company_id: number
          created_at: string
          description: string
          description_normalized: string
          id: number
          owner_id: string
          reduced_code: string
          updated_at: string
        }
        Insert: {
          account_code: string
          company_id: number
          created_at?: string
          description: string
          description_normalized: string
          id?: never
          owner_id: string
          reduced_code: string
          updated_at?: string
        }
        Update: {
          account_code?: string
          company_id?: number
          created_at?: string
          description?: string
          description_normalized?: string
          id?: never
          owner_id?: string
          reduced_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounts_company_owner_fkey"
            columns: ["company_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      companies: {
        Row: {
          cnpj: string
          created_at: string
          id: number
          name: string
          owner_id: string
          updated_at: string
        }
        Insert: {
          cnpj: string
          created_at?: string
          id?: never
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          cnpj?: string
          created_at?: string
          id?: never
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      import_accounts: {
        Row: {
          account_id: number
          closing_balance: number
          closing_side: string
          created_at: string
          first_sheet_name: string
          first_source_row: number
          id: number
          import_id: number
          opening_balance: number
          opening_side: string
          owner_id: string
          total_credit: number
          total_debit: number
          transaction_count: number
        }
        Insert: {
          account_id: number
          closing_balance: number
          closing_side: string
          created_at?: string
          first_sheet_name: string
          first_source_row: number
          id?: never
          import_id: number
          opening_balance: number
          opening_side: string
          owner_id: string
          total_credit: number
          total_debit: number
          transaction_count: number
        }
        Update: {
          account_id?: number
          closing_balance?: number
          closing_side?: string
          created_at?: string
          first_sheet_name?: string
          first_source_row?: number
          id?: never
          import_id?: number
          opening_balance?: number
          opening_side?: string
          owner_id?: string
          total_credit?: number
          total_debit?: number
          transaction_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "import_accounts_account_owner_fkey"
            columns: ["account_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_accounts_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_accounts_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      import_entry_changes: {
        Row: {
          account_code: string
          after_data: Json | null
          baseline_import_id: number | null
          before_data: Json | null
          change_ordinal: number
          change_type: string
          changed_fields: string[]
          created_at: string
          effective_date: string
          id: number
          import_id: number
          journal_entry_code: string
          match_method: string
          new_entry_id: number | null
          old_entry_id: number | null
          owner_id: string
        }
        Insert: {
          account_code: string
          after_data?: Json | null
          baseline_import_id?: number | null
          before_data?: Json | null
          change_ordinal: number
          change_type: string
          changed_fields?: string[]
          created_at?: string
          effective_date: string
          id?: never
          import_id: number
          journal_entry_code: string
          match_method: string
          new_entry_id?: number | null
          old_entry_id?: number | null
          owner_id: string
        }
        Update: {
          account_code?: string
          after_data?: Json | null
          baseline_import_id?: number | null
          before_data?: Json | null
          change_ordinal?: number
          change_type?: string
          changed_fields?: string[]
          created_at?: string
          effective_date?: string
          id?: never
          import_id?: number
          journal_entry_code?: string
          match_method?: string
          new_entry_id?: number | null
          old_entry_id?: number | null
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_entry_changes_baseline_owner_fkey"
            columns: ["baseline_import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_entry_changes_baseline_owner_fkey"
            columns: ["baseline_import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_entry_changes_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_entry_changes_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_entry_changes_new_entry_owner_fkey"
            columns: ["new_entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_entry_changes_new_entry_owner_fkey"
            columns: ["new_entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries_ready"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_entry_changes_old_entry_owner_fkey"
            columns: ["old_entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_entry_changes_old_entry_owner_fkey"
            columns: ["old_entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries_ready"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      import_issues: {
        Row: {
          created_at: string
          details: Json
          field_name: string | null
          id: number
          import_id: number
          issue_code: string
          message: string
          owner_id: string
          severity: string
          sheet_name: string | null
          source_row: number | null
        }
        Insert: {
          created_at?: string
          details?: Json
          field_name?: string | null
          id?: never
          import_id: number
          issue_code: string
          message: string
          owner_id: string
          severity: string
          sheet_name?: string | null
          source_row?: number | null
        }
        Update: {
          created_at?: string
          details?: Json
          field_name?: string | null
          id?: never
          import_id?: number
          issue_code?: string
          message?: string
          owner_id?: string
          severity?: string
          sheet_name?: string | null
          source_row?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "import_issues_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_issues_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      import_sheets: {
        Row: {
          account_header_row_count: number
          blank_row_count: number
          created_at: string
          header_row_count: number
          id: number
          import_id: number
          owner_id: string
          physical_row_count: number
          sheet_index: number
          sheet_name: string
          transaction_count: number
        }
        Insert: {
          account_header_row_count?: number
          blank_row_count?: number
          created_at?: string
          header_row_count?: number
          id?: never
          import_id: number
          owner_id: string
          physical_row_count: number
          sheet_index: number
          sheet_name: string
          transaction_count: number
        }
        Update: {
          account_header_row_count?: number
          blank_row_count?: number
          created_at?: string
          header_row_count?: number
          id?: never
          import_id?: number
          owner_id?: string
          physical_row_count?: number
          sheet_index?: number
          sheet_name?: string
          transaction_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "import_sheets_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "import_sheets_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      imports: {
        Row: {
          account_count: number
          company_id: number
          comparison: Json
          completed_at: string | null
          created_at: string
          credit_total: number
          debit_credit_delta: number
          debit_total: number
          failure_message: string | null
          file_name: string
          file_sha256: string
          file_size_bytes: number
          id: number
          is_active: boolean
          owner_id: string
          period_end: string
          period_start: string
          physical_row_count: number
          previous_import_id: number | null
          result_center_count: number
          review_decision: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          schema_profile: string
          sheet_count: number
          started_at: string | null
          status: string
          storage_object_path: string | null
          transaction_count: number
          updated_at: string
          version_number: number
        }
        Insert: {
          account_count: number
          company_id: number
          comparison?: Json
          completed_at?: string | null
          created_at?: string
          credit_total: number
          debit_credit_delta: number
          debit_total: number
          failure_message?: string | null
          file_name: string
          file_sha256: string
          file_size_bytes: number
          id?: never
          is_active?: boolean
          owner_id: string
          period_end: string
          period_start: string
          physical_row_count: number
          previous_import_id?: number | null
          result_center_count: number
          review_decision?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          schema_profile: string
          sheet_count: number
          started_at?: string | null
          status?: string
          storage_object_path?: string | null
          transaction_count: number
          updated_at?: string
          version_number?: number
        }
        Update: {
          account_count?: number
          company_id?: number
          comparison?: Json
          completed_at?: string | null
          created_at?: string
          credit_total?: number
          debit_credit_delta?: number
          debit_total?: number
          failure_message?: string | null
          file_name?: string
          file_sha256?: string
          file_size_bytes?: number
          id?: never
          is_active?: boolean
          owner_id?: string
          period_end?: string
          period_start?: string
          physical_row_count?: number
          previous_import_id?: number | null
          result_center_count?: number
          review_decision?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          schema_profile?: string
          sheet_count?: number
          started_at?: string | null
          status?: string
          storage_object_path?: string | null
          transaction_count?: number
          updated_at?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "imports_company_owner_fkey"
            columns: ["company_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "imports_previous_owner_fkey"
            columns: ["previous_import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "imports_previous_owner_fkey"
            columns: ["previous_import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      ledger_entries: {
        Row: {
          account_id: number
          balance_side: string
          batch_code: string
          content_fingerprint: string
          core_fingerprint: string
          created_at: string
          credit: number
          debit: number
          history_normalized: string
          history_raw: string
          id: number
          import_id: number
          journal_entry_code: string
          owner_id: string
          posting_date: string
          result_center_id: number
          review_fingerprint: string
          running_balance: number
          sheet_index: number
          sheet_name: string
          source_ordinal: number
          source_row: number
        }
        Insert: {
          account_id: number
          balance_side: string
          batch_code: string
          content_fingerprint: string
          core_fingerprint: string
          created_at?: string
          credit: number
          debit: number
          history_normalized: string
          history_raw: string
          id?: never
          import_id: number
          journal_entry_code: string
          owner_id: string
          posting_date: string
          result_center_id: number
          review_fingerprint: string
          running_balance: number
          sheet_index: number
          sheet_name: string
          source_ordinal: number
          source_row: number
        }
        Update: {
          account_id?: number
          balance_side?: string
          batch_code?: string
          content_fingerprint?: string
          core_fingerprint?: string
          created_at?: string
          credit?: number
          debit?: number
          history_normalized?: string
          history_raw?: string
          id?: never
          import_id?: number
          journal_entry_code?: string
          owner_id?: string
          posting_date?: string
          result_center_id?: number
          review_fingerprint?: string
          running_balance?: number
          sheet_index?: number
          sheet_name?: string
          source_ordinal?: number
          source_row?: number
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_account_owner_fkey"
            columns: ["account_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "ledger_entries_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "ledger_entries_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "ledger_entries_result_center_owner_fkey"
            columns: ["result_center_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "result_centers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      result_centers: {
        Row: {
          center_code: string
          company_id: number
          created_at: string
          description: string | null
          id: number
          owner_id: string
          updated_at: string
        }
        Insert: {
          center_code: string
          company_id: number
          created_at?: string
          description?: string | null
          id?: never
          owner_id: string
          updated_at?: string
        }
        Update: {
          center_code?: string
          company_id?: number
          created_at?: string
          description?: string | null
          id?: never
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_centers_company_owner_fkey"
            columns: ["company_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
    }
    Views: {
      import_history: {
        Row: {
          account_count: number | null
          cnpj: string | null
          company_id: number | null
          company_name: string | null
          comparison: Json | null
          completed_at: string | null
          created_at: string | null
          credit_total: number | null
          debit_credit_delta: number | null
          debit_total: number | null
          failure_message: string | null
          file_name: string | null
          file_sha256: string | null
          file_size_bytes: number | null
          id: number | null
          is_active: boolean | null
          owner_id: string | null
          period_end: string | null
          period_start: string | null
          physical_row_count: number | null
          previous_import_id: number | null
          result_center_count: number | null
          schema_profile: string | null
          sheet_count: number | null
          started_at: string | null
          status: string | null
          storage_object_path: string | null
          transaction_count: number | null
          updated_at: string | null
          version_number: number | null
        }
        Relationships: [
          {
            foreignKeyName: "imports_company_owner_fkey"
            columns: ["company_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "imports_previous_owner_fkey"
            columns: ["previous_import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "imports_previous_owner_fkey"
            columns: ["previous_import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      ledger_entries_ready: {
        Row: {
          account_code: string | null
          account_description: string | null
          balance_side: string | null
          batch_code: string | null
          content_fingerprint: string | null
          core_fingerprint: string | null
          credit: number | null
          debit: number | null
          file_name: string | null
          history_normalized: string | null
          history_raw: string | null
          id: number | null
          import_id: number | null
          is_active: boolean | null
          journal_entry_code: string | null
          owner_id: string | null
          period_end: string | null
          period_start: string | null
          posting_date: string | null
          reduced_code: string | null
          result_center_code: string | null
          running_balance: number | null
          sheet_index: number | null
          sheet_name: string | null
          source_ordinal: number | null
          source_row: number | null
          version_number: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "import_history"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "ledger_entries_import_owner_fkey"
            columns: ["import_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "imports"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
    }
    Functions: {
      activate_import: {
        Args: { p_import_id: number }
        Returns: {
          account_count: number
          company_id: number
          comparison: Json
          completed_at: string | null
          created_at: string
          credit_total: number
          debit_credit_delta: number
          debit_total: number
          failure_message: string | null
          file_name: string
          file_sha256: string
          file_size_bytes: number
          id: number
          is_active: boolean
          owner_id: string
          period_end: string
          period_start: string
          physical_row_count: number
          previous_import_id: number | null
          result_center_count: number
          review_decision: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          schema_profile: string
          sheet_count: number
          started_at: string | null
          status: string
          storage_object_path: string | null
          transaction_count: number
          updated_at: string
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "imports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finalize_import: {
        Args: {
          p_expected_credit: number
          p_expected_debit: number
          p_expected_entries: number
          p_import_id: number
        }
        Returns: {
          account_count: number
          company_id: number
          comparison: Json
          completed_at: string | null
          created_at: string
          credit_total: number
          debit_credit_delta: number
          debit_total: number
          failure_message: string | null
          file_name: string
          file_sha256: string
          file_size_bytes: number
          id: number
          is_active: boolean
          owner_id: string
          period_end: string
          period_start: string
          physical_row_count: number
          previous_import_id: number | null
          result_center_count: number
          review_decision: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          schema_profile: string
          sheet_count: number
          started_at: string | null
          status: string
          storage_object_path: string | null
          transaction_count: number
          updated_at: string
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "imports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resolve_import_review: {
        Args: { p_decision: string; p_import_id: number }
        Returns: {
          account_count: number
          company_id: number
          comparison: Json
          completed_at: string | null
          created_at: string
          credit_total: number
          debit_credit_delta: number
          debit_total: number
          failure_message: string | null
          file_name: string
          file_sha256: string
          file_size_bytes: number
          id: number
          is_active: boolean
          owner_id: string
          period_end: string
          period_start: string
          physical_row_count: number
          previous_import_id: number | null
          result_center_count: number
          review_decision: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          schema_profile: string
          sheet_count: number
          started_at: string | null
          status: string
          storage_object_path: string | null
          transaction_count: number
          updated_at: string
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "imports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
