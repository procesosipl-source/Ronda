
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "admission": {
                  Row: {
                    "admission_kind": string,"admitted_at": string,"authorized_days": number | null,"created_at": string,"created_by": string | null,"discharge_kind": string | null,"discharge_reason": string | null,"discharged_at": string | null,"discharged_by": string | null,"id": string,"indicated_by": string | null,"institution_id": string,"patient_id": string,"payer_id": string | null,"pending_authorization": boolean,"reason": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "admission_kind"?: string,"admitted_at": string,"authorized_days"?: number | null,"created_at"?: string,"created_by"?: string | null,"discharge_kind"?: string | null,"discharge_reason"?: string | null,"discharged_at"?: string | null,"discharged_by"?: string | null,"id"?: string,"indicated_by"?: string | null,"institution_id": string,"patient_id": string,"payer_id"?: string | null,"pending_authorization"?: boolean,"reason": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "admission_kind"?: string,"admitted_at"?: string,"authorized_days"?: number | null,"created_at"?: string,"created_by"?: string | null,"discharge_kind"?: string | null,"discharge_reason"?: string | null,"discharged_at"?: string | null,"discharged_by"?: string | null,"id"?: string,"indicated_by"?: string | null,"institution_id"?: string,"patient_id"?: string,"payer_id"?: string | null,"pending_authorization"?: boolean,"reason"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "admission_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "admission_discharged_by_fkey"
      columns: ["discharged_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "admission_institution_id_indicated_by_fkey"
      columns: ["institution_id","indicated_by"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "admission_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "admission_institution_id_payer_id_fkey"
      columns: ["institution_id","payer_id"]
isOneToOne: false
      referencedRelation: "payer"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "admission_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"admission_extension": {
                  Row: {
                    "admission_id": string,"approved_days": number | null,"id": string,"institution_id": string,"reason": string,"requested_at": string,"requested_by": string | null,"requested_days": number,"responded_at": string | null,"responded_by": string | null,"response_reason": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admission_id": string,"approved_days"?: number | null,"id"?: string,"institution_id": string,"reason": string,"requested_at"?: string,"requested_by"?: string | null,"requested_days": number,"responded_at"?: string | null,"responded_by"?: string | null,"response_reason"?: string | null,"status"?: string
                  }
                  Update: {
                    "admission_id"?: string,"approved_days"?: number | null,"id"?: string,"institution_id"?: string,"reason"?: string,"requested_at"?: string,"requested_by"?: string | null,"requested_days"?: number,"responded_at"?: string | null,"responded_by"?: string | null,"response_reason"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admission_extension_institution_id_admission_id_fkey"
      columns: ["institution_id","admission_id"]
isOneToOne: false
      referencedRelation: "admission"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "admission_extension_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "admission_extension_responded_by_fkey"
      columns: ["responded_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"agenda_block": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"ends_at": string,"id": string,"institution_id": string,"professional_id": string | null,"reason": string,"site_id": string | null,"starts_at": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"ends_at": string,"id"?: string,"institution_id": string,"professional_id"?: string | null,"reason": string,"site_id"?: string | null,"starts_at": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"ends_at"?: string,"id"?: string,"institution_id"?: string,"professional_id"?: string | null,"reason"?: string,"site_id"?: string | null,"starts_at"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "agenda_block_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agenda_block_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agenda_block_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "agenda_block_institution_id_site_id_fkey"
      columns: ["institution_id","site_id"]
isOneToOne: false
      referencedRelation: "site"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"appointment": {
                  Row: {
                    "arrived_at": string | null,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"cancelled_by_institution": boolean | null,"confirmed_at": string | null,"confirmed_via": string | null,"created_at": string,"created_by": string | null,"ends_at": string,"finished_at": string | null,"id": string,"institution_id": string,"is_overbook": boolean,"no_show_at": string | null,"no_show_by_system": boolean,"no_show_corrected_at": string | null,"no_show_corrected_by": string | null,"no_show_correction_reason": string | null,"overbook_reason": string | null,"patient_id": string,"professional_id": string,"rescheduled_to_id": string | null,"series_id": string | null,"session_type_id": string,"site_id": string,"started_at": string | null,"starts_at": string,"status": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "arrived_at"?: string | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"cancelled_by_institution"?: boolean | null,"confirmed_at"?: string | null,"confirmed_via"?: string | null,"created_at"?: string,"created_by"?: string | null,"ends_at": string,"finished_at"?: string | null,"id"?: string,"institution_id": string,"is_overbook"?: boolean,"no_show_at"?: string | null,"no_show_by_system"?: boolean,"no_show_corrected_at"?: string | null,"no_show_corrected_by"?: string | null,"no_show_correction_reason"?: string | null,"overbook_reason"?: string | null,"patient_id": string,"professional_id": string,"rescheduled_to_id"?: string | null,"series_id"?: string | null,"session_type_id": string,"site_id": string,"started_at"?: string | null,"starts_at": string,"status"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "arrived_at"?: string | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"cancelled_by_institution"?: boolean | null,"confirmed_at"?: string | null,"confirmed_via"?: string | null,"created_at"?: string,"created_by"?: string | null,"ends_at"?: string,"finished_at"?: string | null,"id"?: string,"institution_id"?: string,"is_overbook"?: boolean,"no_show_at"?: string | null,"no_show_by_system"?: boolean,"no_show_corrected_at"?: string | null,"no_show_corrected_by"?: string | null,"no_show_correction_reason"?: string | null,"overbook_reason"?: string | null,"patient_id"?: string,"professional_id"?: string,"rescheduled_to_id"?: string | null,"series_id"?: string | null,"session_type_id"?: string,"site_id"?: string,"started_at"?: string | null,"starts_at"?: string,"status"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "appointment_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "appointment_institution_id_series_id_fkey"
      columns: ["institution_id","series_id"]
isOneToOne: false
      referencedRelation: "appointment_series"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "appointment_institution_id_session_type_id_fkey"
      columns: ["institution_id","session_type_id"]
isOneToOne: false
      referencedRelation: "session_type"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "appointment_institution_id_site_id_fkey"
      columns: ["institution_id","site_id"]
isOneToOne: false
      referencedRelation: "site"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "appointment_rescheduled_to_fkey"
      columns: ["institution_id","rescheduled_to_id"]
isOneToOne: false
      referencedRelation: "appointment"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "appointment_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"appointment_series": {
                  Row: {
                    "created_at": string,"created_by": string | null,"frequency_weeks": number,"id": string,"institution_id": string,"patient_id": string,"professional_id": string,"until_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"frequency_weeks": number,"id"?: string,"institution_id": string,"patient_id": string,"professional_id": string,"until_date": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"frequency_weeks"?: number,"id"?: string,"institution_id"?: string,"patient_id"?: string,"professional_id"?: string,"until_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_series_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_series_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "appointment_series_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"attendance": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"group_session_id": string,"id": string,"institution_id": string,"patient_id": string,"present": boolean,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"group_session_id": string,"id"?: string,"institution_id": string,"patient_id": string,"present": boolean,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"group_session_id"?: string,"id"?: string,"institution_id"?: string,"patient_id"?: string,"present"?: boolean,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_institution_id_group_session_id_fkey"
      columns: ["institution_id","group_session_id"]
isOneToOne: false
      referencedRelation: "group_session"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "attendance_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"audit_action": {
                  Row: {
                    "code": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"id"?: string,"name": string
                  }
                  Update: {
                    "code"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audit_log": {
                  Row: {
                    "action_id": string,"details": NonNullable<Json>,"entity": string | null,"id": string,"institution_id": string,"occurred_at": string,"record_id": string | null,"role_codes": (string)[],"user_id": string | null,"user_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action_id": string,"details"?: NonNullable<Json>,"entity"?: string | null,"id"?: string,"institution_id": string,"occurred_at"?: string,"record_id"?: string | null,"role_codes"?: (string)[],"user_id"?: string | null,"user_name"?: string | null
                  }
                  Update: {
                    "action_id"?: string,"details"?: NonNullable<Json>,"entity"?: string | null,"id"?: string,"institution_id"?: string,"occurred_at"?: string,"record_id"?: string | null,"role_codes"?: (string)[],"user_id"?: string | null,"user_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_action_id_fkey"
      columns: ["action_id"]
isOneToOne: false
      referencedRelation: "audit_action"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_log_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_log_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"bed": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"room_id": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"room_id": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"room_id"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bed_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bed_institution_id_room_id_fkey"
      columns: ["institution_id","room_id"]
isOneToOne: false
      referencedRelation: "room"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"bed_occupancy": {
                  Row: {
                    "admission_id": string,"bed_id": string,"created_by": string | null,"end_reason": string | null,"ended_at": string | null,"ended_by": string | null,"id": string,"institution_id": string,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admission_id": string,"bed_id": string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id": string,"started_at": string
                  }
                  Update: {
                    "admission_id"?: string,"bed_id"?: string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id"?: string,"started_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bed_occupancy_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bed_occupancy_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bed_occupancy_institution_id_admission_id_fkey"
      columns: ["institution_id","admission_id"]
isOneToOne: false
      referencedRelation: "admission"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "bed_occupancy_institution_id_bed_id_fkey"
      columns: ["institution_id","bed_id"]
isOneToOne: false
      referencedRelation: "bed"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"billing_period": {
                  Row: {
                    "created_at": string,"id": string,"institution_id": string,"period": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"institution_id": string,"period": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"institution_id"?: string,"period"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_period_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_period_event": {
                  Row: {
                    "billing_period_id": string,"id": string,"institution_id": string,"kind": string,"occurred_at": string,"occurred_by": string | null,"patient_count": number | null,"reason": string | null,"submitted_authorizations": number | null,"total_amount": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_period_id": string,"id"?: string,"institution_id": string,"kind": string,"occurred_at"?: string,"occurred_by"?: string | null,"patient_count"?: number | null,"reason"?: string | null,"submitted_authorizations"?: number | null,"total_amount"?: number | null
                  }
                  Update: {
                    "billing_period_id"?: string,"id"?: string,"institution_id"?: string,"kind"?: string,"occurred_at"?: string,"occurred_by"?: string | null,"patient_count"?: number | null,"reason"?: string | null,"submitted_authorizations"?: number | null,"total_amount"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_period_event_institution_id_billing_period_id_fkey"
      columns: ["institution_id","billing_period_id"]
isOneToOne: false
      referencedRelation: "billing_period"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "billing_period_event_occurred_by_fkey"
      columns: ["occurred_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_snapshot_line": {
                  Row: {
                    "amount": number,"authorization_id": string | null,"document_number": string | null,"event_id": string,"id": string,"institution_id": string,"member_number": string | null,"patient_id": string,"patient_name": string,"payer_id": string,"payer_name": string,"quantity": number,"service_code": string | null,"service_id": string,"service_name": string,"source": string,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"authorization_id"?: string | null,"document_number"?: string | null,"event_id": string,"id"?: string,"institution_id": string,"member_number"?: string | null,"patient_id": string,"patient_name": string,"payer_id": string,"payer_name": string,"quantity": number,"service_code"?: string | null,"service_id": string,"service_name": string,"source": string,"unit_price": number
                  }
                  Update: {
                    "amount"?: number,"authorization_id"?: string | null,"document_number"?: string | null,"event_id"?: string,"id"?: string,"institution_id"?: string,"member_number"?: string | null,"patient_id"?: string,"patient_name"?: string,"payer_id"?: string,"payer_name"?: string,"quantity"?: number,"service_code"?: string | null,"service_id"?: string,"service_name"?: string,"source"?: string,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_snapshot_line_institution_id_authorization_id_fkey"
      columns: ["institution_id","authorization_id"]
isOneToOne: false
      referencedRelation: "payer_authorization"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "billing_snapshot_line_institution_id_event_id_fkey"
      columns: ["institution_id","event_id"]
isOneToOne: false
      referencedRelation: "billing_period_event"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "billing_snapshot_line_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "billing_snapshot_line_institution_id_payer_id_fkey"
      columns: ["institution_id","payer_id"]
isOneToOne: false
      referencedRelation: "payer"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "billing_snapshot_line_institution_id_service_id_fkey"
      columns: ["institution_id","service_id"]
isOneToOne: false
      referencedRelation: "service"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"care_team_member": {
                  Row: {
                    "created_at": string,"created_by": string | null,"end_reason": string | null,"ended_at": string | null,"ended_by": string | null,"id": string,"institution_id": string,"patient_id": string,"professional_id": string,"team_role": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id": string,"patient_id": string,"professional_id": string,"team_role": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id"?: string,"patient_id"?: string,"professional_id"?: string,"team_role"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "care_team_member_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "care_team_member_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "care_team_member_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "care_team_member_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"clinical_note": {
                  Row: {
                    "appointment_id": string | null,"body": string,"content_hash": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"group_session_id": string | null,"id": string,"institution_id": string,"origin": string,"patient_id": string,"professional_id": string,"session_date": string,"signed_at": string | null,"signed_by": string | null,"signed_discipline_name": string | null,"signed_license_kind": string | null,"signed_license_number": string | null,"signed_license_province": string | null,"signed_professional_name": string | null,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"body": string,"content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"group_session_id"?: string | null,"id"?: string,"institution_id": string,"origin"?: string,"patient_id": string,"professional_id": string,"session_date": string,"signed_at"?: string | null,"signed_by"?: string | null,"signed_discipline_name"?: string | null,"signed_license_kind"?: string | null,"signed_license_number"?: string | null,"signed_license_province"?: string | null,"signed_professional_name"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string | null,"body"?: string,"content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"group_session_id"?: string | null,"id"?: string,"institution_id"?: string,"origin"?: string,"patient_id"?: string,"professional_id"?: string,"session_date"?: string,"signed_at"?: string | null,"signed_by"?: string | null,"signed_discipline_name"?: string | null,"signed_license_kind"?: string | null,"signed_license_number"?: string | null,"signed_license_province"?: string | null,"signed_professional_name"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinical_note_group_session_fkey"
      columns: ["institution_id","group_session_id"]
isOneToOne: false
      referencedRelation: "group_session"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "clinical_note_institution_id_appointment_id_fkey"
      columns: ["institution_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointment"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "clinical_note_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinical_note_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "clinical_note_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"clinical_note_addendum": {
                  Row: {
                    "body": string,"clinical_note_id": string,"content_hash": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"patient_id": string,"professional_id": string,"signed_at": string | null,"signed_by": string | null,"signed_discipline_name": string | null,"signed_license_kind": string | null,"signed_license_number": string | null,"signed_license_province": string | null,"signed_professional_name": string | null,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"clinical_note_id": string,"content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"patient_id": string,"professional_id": string,"signed_at"?: string | null,"signed_by"?: string | null,"signed_discipline_name"?: string | null,"signed_license_kind"?: string | null,"signed_license_number"?: string | null,"signed_license_province"?: string | null,"signed_professional_name"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "body"?: string,"clinical_note_id"?: string,"content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"patient_id"?: string,"professional_id"?: string,"signed_at"?: string | null,"signed_by"?: string | null,"signed_discipline_name"?: string | null,"signed_license_kind"?: string | null,"signed_license_number"?: string | null,"signed_license_province"?: string | null,"signed_professional_name"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinical_note_addendum_institution_id_clinical_note_id_pat_fkey"
      columns: ["institution_id","clinical_note_id","patient_id"]
isOneToOne: false
      referencedRelation: "clinical_note"
      referencedColumns: ["institution_id","id","patient_id"]
    },{
      foreignKeyName: "clinical_note_addendum_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinical_note_addendum_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"clinical_record_export": {
                  Row: {
                    "addendum_count": number,"completed_at": string | null,"document_count": number,"file_hash": string | null,"id": string,"institution_id": string,"note_count": number,"patient_id": string,"requested_at": string,"requested_by": string,"storage_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "addendum_count": number,"completed_at"?: string | null,"document_count": number,"file_hash"?: string | null,"id"?: string,"institution_id": string,"note_count": number,"patient_id": string,"requested_at"?: string,"requested_by": string,"storage_path"?: string | null
                  }
                  Update: {
                    "addendum_count"?: number,"completed_at"?: string | null,"document_count"?: number,"file_hash"?: string | null,"id"?: string,"institution_id"?: string,"note_count"?: number,"patient_id"?: string,"requested_at"?: string,"requested_by"?: string,"storage_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinical_record_export_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "clinical_record_export_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "clinical_record_export_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"coverage_exception": {
                  Row: {
                    "created_at": string,"created_by": string | null,"end_reason": string | null,"ended_at": string | null,"ended_by": string | null,"id": string,"institution_id": string,"patient_id": string,"reason": string,"service_id": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id": string,"patient_id": string,"reason": string,"service_id": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id"?: string,"patient_id"?: string,"reason"?: string,"service_id"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "coverage_exception_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_exception_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_exception_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "coverage_exception_institution_id_service_id_fkey"
      columns: ["institution_id","service_id"]
isOneToOne: false
      referencedRelation: "service"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"coverage_rule": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"min_weekly_frequency": number | null,"modality": string,"payer_id": string | null,"payer_operator": string,"position": number,"replaces_id": string | null,"result_kind": string,"service_id": string | null,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"min_weekly_frequency"?: number | null,"modality"?: string,"payer_id"?: string | null,"payer_operator"?: string,"position": number,"replaces_id"?: string | null,"result_kind": string,"service_id"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"min_weekly_frequency"?: number | null,"modality"?: string,"payer_id"?: string | null,"payer_operator"?: string,"position"?: number,"replaces_id"?: string | null,"result_kind"?: string,"service_id"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "coverage_rule_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_rule_deleted_by_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_rule_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "coverage_rule_institution_id_payer_id_fkey"
      columns: ["institution_id","payer_id"]
isOneToOne: false
      referencedRelation: "payer"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "coverage_rule_institution_id_replaces_id_fkey"
      columns: ["institution_id","replaces_id"]
isOneToOne: false
      referencedRelation: "coverage_rule"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "coverage_rule_institution_id_service_id_fkey"
      columns: ["institution_id","service_id"]
isOneToOne: false
      referencedRelation: "service"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "coverage_rule_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"coverage_rule_status": {
                  Row: {
                    "institution_id": string,"rule_id": string,"status_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "institution_id": string,"rule_id": string,"status_id": string
                  }
                  Update: {
                    "institution_id"?: string,"rule_id"?: string,"status_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coverage_rule_status_institution_id_rule_id_fkey"
      columns: ["institution_id","rule_id"]
isOneToOne: false
      referencedRelation: "coverage_rule"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "coverage_rule_status_institution_id_status_id_fkey"
      columns: ["institution_id","status_id"]
isOneToOne: false
      referencedRelation: "patient_status"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"discipline": {
                  Row: {
                    "can_prescribe": boolean,"code": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"sort_order": number,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "can_prescribe"?: boolean,"code"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"sort_order"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "can_prescribe"?: boolean,"code"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "discipline_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"document_type": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"is_clinical_record": boolean,"name": string,"sort_order": number,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"is_clinical_record"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"is_clinical_record"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_type_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"group_activity": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"professional_id": string,"site_id": string | null,"start_time": string | null,"updated_at": string | null,"updated_by": string | null,"weekday": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"professional_id": string,"site_id"?: string | null,"start_time"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null,"weekday"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"professional_id"?: string,"site_id"?: string | null,"start_time"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null,"weekday"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_activity_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_activity_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "group_activity_institution_id_site_id_fkey"
      columns: ["institution_id","site_id"]
isOneToOne: false
      referencedRelation: "site"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"group_enrollment": {
                  Row: {
                    "created_at": string,"created_by": string | null,"end_reason": string | null,"ended_at": string | null,"ended_by": string | null,"group_activity_id": string,"id": string,"institution_id": string,"patient_id": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"group_activity_id": string,"id"?: string,"institution_id": string,"patient_id": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"end_reason"?: string | null,"ended_at"?: string | null,"ended_by"?: string | null,"group_activity_id"?: string,"id"?: string,"institution_id"?: string,"patient_id"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_enrollment_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_enrollment_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "group_enrollment_institution_id_group_activity_id_fkey"
      columns: ["institution_id","group_activity_id"]
isOneToOne: false
      referencedRelation: "group_activity"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "group_enrollment_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"group_session": {
                  Row: {
                    "content_hash": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"group_activity_id": string,"id": string,"institution_id": string,"observation": string | null,"session_date": string,"signed_at": string | null,"signed_by": string | null,"signed_professional_name": string | null,"topic": string | null,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"group_activity_id": string,"id"?: string,"institution_id": string,"observation"?: string | null,"session_date": string,"signed_at"?: string | null,"signed_by"?: string | null,"signed_professional_name"?: string | null,"topic"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"group_activity_id"?: string,"id"?: string,"institution_id"?: string,"observation"?: string | null,"session_date"?: string,"signed_at"?: string | null,"signed_by"?: string | null,"signed_professional_name"?: string | null,"topic"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_session_institution_id_group_activity_id_fkey"
      columns: ["institution_id","group_activity_id"]
isOneToOne: false
      referencedRelation: "group_activity"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"holiday": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"holiday_date": string,"id": string,"institution_id": string,"name": string,"note": string | null,"origin": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"holiday_date": string,"id"?: string,"institution_id": string,"name": string,"note"?: string | null,"origin": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"holiday_date"?: string,"id"?: string,"institution_id"?: string,"name"?: string,"note"?: string | null,"origin"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "holiday_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"import_mapping": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"institution_id": string,"kind": string,"source_key": string,"source_text": string,"target_id": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id": string,"kind": string,"source_key": string,"source_text": string,"target_id": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id"?: string,"kind"?: string,"source_key"?: string,"source_text"?: string,"target_id"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_mapping_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "import_mapping_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "import_mapping_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"import_run": {
                  Row: {
                    "applied": boolean,"created_at": string,"created_by": string | null,"created_count": number,"error_count": number,"existing_count": number,"file_name": string | null,"id": string,"institution_id": string,"kind": string,"report": NonNullable<Json>,"total_rows": number
                  }
                  ComputedFields: never
                  Insert: {
                    "applied": boolean,"created_at"?: string,"created_by"?: string | null,"created_count": number,"error_count": number,"existing_count": number,"file_name"?: string | null,"id"?: string,"institution_id": string,"kind": string,"report": NonNullable<Json>,"total_rows": number
                  }
                  Update: {
                    "applied"?: boolean,"created_at"?: string,"created_by"?: string | null,"created_count"?: number,"error_count"?: number,"existing_count"?: number,"file_name"?: string | null,"id"?: string,"institution_id"?: string,"kind"?: string,"report"?: NonNullable<Json>,"total_rows"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_run_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "import_run_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"institution": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"legal_name": string | null,"name": string,"tax_id": string | null,"timezone": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"legal_name"?: string | null,"name": string,"tax_id"?: string | null,"timezone"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"legal_name"?: string | null,"name"?: string,"tax_id"?: string | null,"timezone"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"institution_module": {
                  Row: {
                    "activated_at": string,"activated_by": string | null,"deactivated_at": string | null,"deactivated_by": string | null,"id": string,"institution_id": string,"module_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string,"activated_by"?: string | null,"deactivated_at"?: string | null,"deactivated_by"?: string | null,"id"?: string,"institution_id": string,"module_id": string
                  }
                  Update: {
                    "activated_at"?: string,"activated_by"?: string | null,"deactivated_at"?: string | null,"deactivated_by"?: string | null,"id"?: string,"institution_id"?: string,"module_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "institution_module_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "institution_module_module_id_fkey"
      columns: ["module_id"]
isOneToOne: false
      referencedRelation: "module"
      referencedColumns: ["id"]
    }
                  ]
                },"institution_setting": {
                  Row: {
                    "created_at": string,"created_by": string | null,"day_close_time": string,"default_appointment_minutes": number,"deleted_at": string | null,"deleted_by": string | null,"id": string,"inpatient_days_warning": number,"institution_id": string,"medication_backdate_minutes": number,"medication_early_minutes": number,"medication_late_minutes": number,"no_show_correction_days": number,"record_view_audit_minutes": number,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"day_close_time"?: string,"default_appointment_minutes"?: number,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"inpatient_days_warning"?: number,"institution_id": string,"medication_backdate_minutes"?: number,"medication_early_minutes"?: number,"medication_late_minutes"?: number,"no_show_correction_days"?: number,"record_view_audit_minutes"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"day_close_time"?: string,"default_appointment_minutes"?: number,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"inpatient_days_warning"?: number,"institution_id"?: string,"medication_backdate_minutes"?: number,"medication_early_minutes"?: number,"medication_late_minutes"?: number,"no_show_correction_days"?: number,"record_view_audit_minutes"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "institution_setting_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: true
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"involuntary_communication": {
                  Row: {
                    "admission_id": string,"communicated_at": string,"created_at": string,"created_by": string | null,"id": string,"institution_id": string,"notes": string | null,"recipient": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admission_id": string,"communicated_at": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id": string,"notes"?: string | null,"recipient": string
                  }
                  Update: {
                    "admission_id"?: string,"communicated_at"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id"?: string,"notes"?: string | null,"recipient"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "involuntary_communication_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "involuntary_communication_institution_id_admission_id_fkey"
      columns: ["institution_id","admission_id"]
isOneToOne: false
      referencedRelation: "admission"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"medication": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"presentation": string | null,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"presentation"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"presentation"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "medication_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"medication_administration": {
                  Row: {
                    "administered_at": string | null,"admission_id": string,"correction_reason": string | null,"id": string,"institution_id": string,"order_id": string,"patient_id": string,"reason_code": string | null,"reason_note": string | null,"recorded_at": string,"recorded_by": string,"replaces_id": string | null,"scheduled_date": string | null,"scheduled_time": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "administered_at"?: string | null,"admission_id": string,"correction_reason"?: string | null,"id"?: string,"institution_id": string,"order_id": string,"patient_id": string,"reason_code"?: string | null,"reason_note"?: string | null,"recorded_at"?: string,"recorded_by": string,"replaces_id"?: string | null,"scheduled_date"?: string | null,"scheduled_time"?: string | null,"status": string
                  }
                  Update: {
                    "administered_at"?: string | null,"admission_id"?: string,"correction_reason"?: string | null,"id"?: string,"institution_id"?: string,"order_id"?: string,"patient_id"?: string,"reason_code"?: string | null,"reason_note"?: string | null,"recorded_at"?: string,"recorded_by"?: string,"replaces_id"?: string | null,"scheduled_date"?: string | null,"scheduled_time"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "medication_administration_institution_id_admission_id_fkey"
      columns: ["institution_id","admission_id"]
isOneToOne: false
      referencedRelation: "admission"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_administration_institution_id_order_id_fkey"
      columns: ["institution_id","order_id"]
isOneToOne: false
      referencedRelation: "medication_order"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_administration_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_administration_institution_id_replaces_id_fkey"
      columns: ["institution_id","replaces_id"]
isOneToOne: false
      referencedRelation: "medication_administration"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_administration_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"medication_order": {
                  Row: {
                    "admission_id": string | null,"created_at": string,"created_by": string | null,"dose": string,"end_note": string | null,"end_reason": string | null,"ended_by": string | null,"id": string,"institution_id": string,"instructions": string | null,"is_prn": boolean,"lineage_id": string,"medication_id": string,"patient_id": string,"prescriber_id": string,"prn_indication": string | null,"replaces_id": string | null,"route_id": string,"valid_from": string,"valid_to": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "admission_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"dose": string,"end_note"?: string | null,"end_reason"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id": string,"instructions"?: string | null,"is_prn"?: boolean,"lineage_id": string,"medication_id": string,"patient_id": string,"prescriber_id": string,"prn_indication"?: string | null,"replaces_id"?: string | null,"route_id": string,"valid_from": string,"valid_to"?: string | null,"version"?: number
                  }
                  Update: {
                    "admission_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"dose"?: string,"end_note"?: string | null,"end_reason"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id"?: string,"instructions"?: string | null,"is_prn"?: boolean,"lineage_id"?: string,"medication_id"?: string,"patient_id"?: string,"prescriber_id"?: string,"prn_indication"?: string | null,"replaces_id"?: string | null,"route_id"?: string,"valid_from"?: string,"valid_to"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "medication_order_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "medication_order_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "medication_order_institution_id_admission_id_fkey"
      columns: ["institution_id","admission_id"]
isOneToOne: false
      referencedRelation: "admission"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_order_institution_id_medication_id_fkey"
      columns: ["institution_id","medication_id"]
isOneToOne: false
      referencedRelation: "medication"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_order_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_order_institution_id_prescriber_id_fkey"
      columns: ["institution_id","prescriber_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_order_institution_id_replaces_id_fkey"
      columns: ["institution_id","replaces_id"]
isOneToOne: false
      referencedRelation: "medication_order"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "medication_order_institution_id_route_id_fkey"
      columns: ["institution_id","route_id"]
isOneToOne: false
      referencedRelation: "medication_route"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"medication_order_time": {
                  Row: {
                    "institution_id": string,"order_id": string,"time_of_day": string
                  }
                  ComputedFields: never
                  Insert: {
                    "institution_id": string,"order_id": string,"time_of_day": string
                  }
                  Update: {
                    "institution_id"?: string,"order_id"?: string,"time_of_day"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "medication_order_time_institution_id_order_id_fkey"
      columns: ["institution_id","order_id"]
isOneToOne: false
      referencedRelation: "medication_order"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"medication_route": {
                  Row: {
                    "code": string,"created_at": string,"deleted_at": string | null,"id": string,"institution_id": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"institution_id": string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "medication_route_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"membership": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"role_id": string,"updated_at": string | null,"updated_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"role_id": string,"updated_at"?: string | null,"updated_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"role_id"?: string,"updated_at"?: string | null,"updated_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "membership_role_id_fkey"
      columns: ["role_id"]
isOneToOne: false
      referencedRelation: "role"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "membership_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"module": {
                  Row: {
                    "code": string,"description": string,"id": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description": string,"id"?: string,"name": string,"sort_order": number
                  }
                  Update: {
                    "code"?: string,"description"?: string,"id"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"module_requirement": {
                  Row: {
                    "module_id": string,"required_module_id": string,"requirement_group": number
                  }
                  ComputedFields: never
                  Insert: {
                    "module_id": string,"required_module_id": string,"requirement_group": number
                  }
                  Update: {
                    "module_id"?: string,"required_module_id"?: string,"requirement_group"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "module_requirement_module_id_fkey"
      columns: ["module_id"]
isOneToOne: false
      referencedRelation: "module"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "module_requirement_required_module_id_fkey"
      columns: ["required_module_id"]
isOneToOne: false
      referencedRelation: "module"
      referencedColumns: ["id"]
    }
                  ]
                },"nursing_control": {
                  Row: {
                    "admission_id": string,"clinical_note_id": string,"created_at": string,"diastolic": number | null,"heart_rate": number | null,"id": string,"institution_id": string,"out_of_range": (string)[],"patient_id": string,"recorded_by": string,"spo2": number | null,"systolic": number | null,"taken_at": string,"temperature": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "admission_id": string,"clinical_note_id": string,"created_at"?: string,"diastolic"?: number | null,"heart_rate"?: number | null,"id"?: string,"institution_id": string,"out_of_range"?: (string)[],"patient_id": string,"recorded_by": string,"spo2"?: number | null,"systolic"?: number | null,"taken_at": string,"temperature"?: number | null
                  }
                  Update: {
                    "admission_id"?: string,"clinical_note_id"?: string,"created_at"?: string,"diastolic"?: number | null,"heart_rate"?: number | null,"id"?: string,"institution_id"?: string,"out_of_range"?: (string)[],"patient_id"?: string,"recorded_by"?: string,"spo2"?: number | null,"systolic"?: number | null,"taken_at"?: string,"temperature"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "nursing_control_institution_id_admission_id_fkey"
      columns: ["institution_id","admission_id"]
isOneToOne: false
      referencedRelation: "admission"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "nursing_control_institution_id_clinical_note_id_patient_id_fkey"
      columns: ["institution_id","clinical_note_id","patient_id"]
isOneToOne: false
      referencedRelation: "clinical_note"
      referencedColumns: ["institution_id","id","patient_id"]
    },{
      foreignKeyName: "nursing_control_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "nursing_control_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"patient": {
                  Row: {
                    "address": string | null,"birth_date": string,"chosen_name": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"document_number": string,"document_number_normalized": string | null,"document_type": string,"email": string | null,"first_name": string,"id": string,"institution_id": string,"last_name": string,"phone": string | null,"registered_sex": string | null,"search_text": string | null,"status_id": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"birth_date": string,"chosen_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"document_number": string,"document_number_normalized"?: never,"document_type": string,"email"?: string | null,"first_name": string,"id"?: string,"institution_id": string,"last_name": string,"phone"?: string | null,"registered_sex"?: string | null,"search_text"?: never,"status_id": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"birth_date"?: string,"chosen_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"document_number"?: string,"document_number_normalized"?: never,"document_type"?: string,"email"?: string | null,"first_name"?: string,"id"?: string,"institution_id"?: string,"last_name"?: string,"phone"?: string | null,"registered_sex"?: string | null,"search_text"?: never,"status_id"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_institution_id_status_id_fkey"
      columns: ["institution_id","status_id"]
isOneToOne: false
      referencedRelation: "patient_status"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"patient_contact": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"full_name": string,"id": string,"institution_id": string,"is_primary": boolean,"patient_id": string,"phone": string,"relationship": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"full_name": string,"id"?: string,"institution_id": string,"is_primary"?: boolean,"patient_id": string,"phone": string,"relationship": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"full_name"?: string,"id"?: string,"institution_id"?: string,"is_primary"?: boolean,"patient_id"?: string,"phone"?: string,"relationship"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_contact_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"patient_coverage": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"institution_id": string,"member_number": string | null,"patient_id": string,"payer_id": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id": string,"member_number"?: string | null,"patient_id": string,"payer_id": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id"?: string,"member_number"?: string | null,"patient_id"?: string,"payer_id"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_coverage_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "patient_coverage_institution_id_payer_id_fkey"
      columns: ["institution_id","payer_id"]
isOneToOne: false
      referencedRelation: "payer"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"patient_document": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"document_date": string,"document_type_id": string,"id": string,"institution_id": string,"mime_type": string,"original_name": string,"patient_id": string,"size_bytes": number,"storage_path": string,"title": string,"updated_at": string | null,"updated_by": string | null,"void_reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"document_date": string,"document_type_id": string,"id": string,"institution_id": string,"mime_type": string,"original_name": string,"patient_id": string,"size_bytes": number,"storage_path": string,"title": string,"updated_at"?: string | null,"updated_by"?: string | null,"void_reason"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"document_date"?: string,"document_type_id"?: string,"id"?: string,"institution_id"?: string,"mime_type"?: string,"original_name"?: string,"patient_id"?: string,"size_bytes"?: number,"storage_path"?: string,"title"?: string,"updated_at"?: string | null,"updated_by"?: string | null,"void_reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_document_created_by_profile_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_document_deleted_by_profile_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_document_institution_id_document_type_id_fkey"
      columns: ["institution_id","document_type_id"]
isOneToOne: false
      referencedRelation: "document_type"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "patient_document_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_document_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"patient_document_access": {
                  Row: {
                    "created_at": string,"document_id": string,"expires_at": string,"id": string,"institution_id": string,"storage_path": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"document_id": string,"expires_at": string,"id"?: string,"institution_id": string,"storage_path": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"document_id"?: string,"expires_at"?: string,"id"?: string,"institution_id"?: string,"storage_path"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_document_access_institution_id_document_id_fkey"
      columns: ["institution_id","document_id"]
isOneToOne: false
      referencedRelation: "patient_document"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "patient_document_access_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"patient_status": {
                  Row: {
                    "allows_appointments": boolean,"code": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"is_billable": boolean,"is_initial": boolean,"name": string,"service_id": string | null,"sort_order": number,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allows_appointments"?: boolean,"code": string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"is_billable"?: boolean,"is_initial"?: boolean,"name": string,"service_id"?: string | null,"sort_order": number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "allows_appointments"?: boolean,"code"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"is_billable"?: boolean,"is_initial"?: boolean,"name"?: string,"service_id"?: string | null,"sort_order"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_status_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_status_service_fkey"
      columns: ["institution_id","service_id"]
isOneToOne: false
      referencedRelation: "service"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"patient_status_history": {
                  Row: {
                    "changed_at": string,"changed_by": string | null,"from_status_id": string | null,"id": string,"institution_id": string,"patient_id": string,"reason": string,"to_status_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"changed_by"?: string | null,"from_status_id"?: string | null,"id"?: string,"institution_id": string,"patient_id": string,"reason": string,"to_status_id": string
                  }
                  Update: {
                    "changed_at"?: string,"changed_by"?: string | null,"from_status_id"?: string | null,"id"?: string,"institution_id"?: string,"patient_id"?: string,"reason"?: string,"to_status_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_status_history_changed_by_profile_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_status_history_institution_id_from_status_id_fkey"
      columns: ["institution_id","from_status_id"]
isOneToOne: false
      referencedRelation: "patient_status"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "patient_status_history_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "patient_status_history_institution_id_to_status_id_fkey"
      columns: ["institution_id","to_status_id"]
isOneToOne: false
      referencedRelation: "patient_status"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"patient_status_transition": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"from_status_id": string,"id": string,"institution_id": string,"to_status_id": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"from_status_id": string,"id"?: string,"institution_id": string,"to_status_id": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"from_status_id"?: string,"id"?: string,"institution_id"?: string,"to_status_id"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_status_transition_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_status_transition_institution_id_from_status_id_fkey"
      columns: ["institution_id","from_status_id"]
isOneToOne: false
      referencedRelation: "patient_status"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "patient_status_transition_institution_id_to_status_id_fkey"
      columns: ["institution_id","to_status_id"]
isOneToOne: false
      referencedRelation: "patient_status"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"payer": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"kind": string,"name": string,"national_code": string | null,"no_show_consumes_authorization": boolean,"requires_member_number": boolean,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"kind": string,"name": string,"national_code"?: string | null,"no_show_consumes_authorization"?: boolean,"requires_member_number"?: boolean,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"kind"?: string,"name"?: string,"national_code"?: string | null,"no_show_consumes_authorization"?: boolean,"requires_member_number"?: boolean,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payer_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"payer_authorization": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_on": string | null,"id": string,"institution_id": string,"paid_amount": number | null,"paid_on": string | null,"patient_id": string,"payer_id": string,"payer_reference": string | null,"period": string,"quantity": number | null,"service_id": string,"status": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"id"?: string,"institution_id": string,"paid_amount"?: number | null,"paid_on"?: string | null,"patient_id": string,"payer_id": string,"payer_reference"?: string | null,"period": string,"quantity"?: number | null,"service_id": string,"status"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"id"?: string,"institution_id"?: string,"paid_amount"?: number | null,"paid_on"?: string | null,"patient_id"?: string,"payer_id"?: string,"payer_reference"?: string | null,"period"?: string,"quantity"?: number | null,"service_id"?: string,"status"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payer_authorization_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payer_authorization_institution_id_patient_id_fkey"
      columns: ["institution_id","patient_id"]
isOneToOne: false
      referencedRelation: "patient"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "payer_authorization_institution_id_payer_id_fkey"
      columns: ["institution_id","payer_id"]
isOneToOne: false
      referencedRelation: "payer"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "payer_authorization_institution_id_service_id_fkey"
      columns: ["institution_id","service_id"]
isOneToOne: false
      referencedRelation: "service"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "payer_authorization_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"payer_authorization_history": {
                  Row: {
                    "authorization_id": string,"changed_at": string,"changed_by": string | null,"from_status": string | null,"id": string,"institution_id": string,"reason": string | null,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "authorization_id": string,"changed_at"?: string,"changed_by"?: string | null,"from_status"?: string | null,"id"?: string,"institution_id": string,"reason"?: string | null,"to_status": string
                  }
                  Update: {
                    "authorization_id"?: string,"changed_at"?: string,"changed_by"?: string | null,"from_status"?: string | null,"id"?: string,"institution_id"?: string,"reason"?: string | null,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payer_authorization_history_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payer_authorization_history_institution_id_authorization_i_fkey"
      columns: ["institution_id","authorization_id"]
isOneToOne: false
      referencedRelation: "payer_authorization"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"price_list_item": {
                  Row: {
                    "amount": number,"closed_at": string | null,"closed_by": string | null,"created_at": string,"created_by": string | null,"id": string,"institution_id": string,"payer_id": string,"service_id": string,"valid_from": string,"valid_to": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id": string,"payer_id": string,"service_id": string,"valid_from": string,"valid_to"?: string | null
                  }
                  Update: {
                    "amount"?: number,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"institution_id"?: string,"payer_id"?: string,"service_id"?: string,"valid_from"?: string,"valid_to"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "price_list_item_closed_by_fkey"
      columns: ["closed_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "price_list_item_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "price_list_item_institution_id_payer_id_fkey"
      columns: ["institution_id","payer_id"]
isOneToOne: false
      referencedRelation: "payer"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "price_list_item_institution_id_service_id_fkey"
      columns: ["institution_id","service_id"]
isOneToOne: false
      referencedRelation: "service"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"professional": {
                  Row: {
                    "appointment_minutes": number | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"discipline_id": string,"email": string | null,"first_name": string,"id": string,"institution_id": string,"last_name": string,"license_kind": string | null,"license_number": string | null,"license_province": string | null,"phone": string | null,"updated_at": string | null,"updated_by": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_minutes"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"discipline_id": string,"email"?: string | null,"first_name": string,"id"?: string,"institution_id": string,"last_name": string,"license_kind"?: string | null,"license_number"?: string | null,"license_province"?: string | null,"phone"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "appointment_minutes"?: number | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"discipline_id"?: string,"email"?: string | null,"first_name"?: string,"id"?: string,"institution_id"?: string,"last_name"?: string,"license_kind"?: string | null,"license_number"?: string | null,"license_province"?: string | null,"phone"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_institution_id_discipline_id_fkey"
      columns: ["institution_id","discipline_id"]
isOneToOne: false
      referencedRelation: "discipline"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "professional_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "professional_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    }
                  ]
                },"role": {
                  Row: {
                    "code": string,"id": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"id"?: string,"name": string,"sort_order": number
                  }
                  Update: {
                    "code"?: string,"id"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"room": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"site_id": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"site_id": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"site_id"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "room_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "room_institution_id_site_id_fkey"
      columns: ["institution_id","site_id"]
isOneToOne: false
      referencedRelation: "site"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"schedule_template": {
                  Row: {
                    "created_at": string,"created_by": string | null,"end_time": string,"ended_at": string | null,"ended_by": string | null,"id": string,"institution_id": string,"professional_id": string,"site_id": string,"start_time": string,"valid_from": string,"valid_to": string | null,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"end_time": string,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id": string,"professional_id": string,"site_id": string,"start_time": string,"valid_from": string,"valid_to"?: string | null,"weekday": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"end_time"?: string,"ended_at"?: string | null,"ended_by"?: string | null,"id"?: string,"institution_id"?: string,"professional_id"?: string,"site_id"?: string,"start_time"?: string,"valid_from"?: string,"valid_to"?: string | null,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedule_template_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_template_ended_by_fkey"
      columns: ["ended_by"]
isOneToOne: false
      referencedRelation: "user_profile"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedule_template_institution_id_professional_id_fkey"
      columns: ["institution_id","professional_id"]
isOneToOne: false
      referencedRelation: "professional"
      referencedColumns: ["institution_id","id"]
    },{
      foreignKeyName: "schedule_template_institution_id_site_id_fkey"
      columns: ["institution_id","site_id"]
isOneToOne: false
      referencedRelation: "site"
      referencedColumns: ["institution_id","id"]
    }
                  ]
                },"service": {
                  Row: {
                    "code": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"unit": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"unit": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "code"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"unit"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"session_type": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"sort_order": number,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"sort_order"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_type_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"site": {
                  Row: {
                    "address": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"id": string,"institution_id": string,"name": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id": string,"name": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"institution_id"?: string,"name"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "site_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                },"user_profile": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"id": string,"updated_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"vital_sign_range": {
                  Row: {
                    "id": string,"institution_id": string,"max_value": number | null,"min_value": number | null,"sign": string,"updated_at": string | null,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"institution_id": string,"max_value"?: number | null,"min_value"?: number | null,"sign": string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Update: {
                    "id"?: string,"institution_id"?: string,"max_value"?: number | null,"min_value"?: number | null,"sign"?: string,"updated_at"?: string | null,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vital_sign_range_institution_id_fkey"
      columns: ["institution_id"]
isOneToOne: false
      referencedRelation: "institution"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_care_team_member":
{ Args: { "p_institution_id": string,"p_patient_id": string,"p_professional_id": string,"p_team_role": string,"p_valid_from"?: string }; Returns: string
                           },
"add_holiday":
{ Args: { "p_date": string,"p_institution_id": string,"p_name": string }; Returns: Json
                           },
"add_schedule_template":
{ Args: { "p_end_time": string,"p_institution_id": string,"p_professional_id": string,"p_site_id": string,"p_start_time": string,"p_valid_from"?: string,"p_weekday": number }; Returns: string
                           },
"admit_patient":
{ Args: { "p_admission_kind"?: string,"p_admitted_at"?: string,"p_authorized_days"?: number,"p_bed_id": string,"p_indicated_by"?: string,"p_institution_id": string,"p_patient_id": string,"p_reason": string }; Returns: string
                           },
"advance_appointment":
{ Args: { "p_appointment_id": string,"p_institution_id": string,"p_step": string,"p_via"?: string }; Returns: boolean
                           },
"audit_people":
{ Args: { "p_institution_id": string }; Returns: {
              "user_id": string,"user_name": string
            }[]
                           },
"authorization_alerts":
{ Args: { "p_institution_id": string }; Returns: Json
                           },
"authorization_board":
{ Args: { "p_institution_id": string,"p_period": string }; Returns: Json
                           },
"bed_map":
{ Args: { "p_institution_id": string }; Returns: Json
                           },
"billing_preview":
{ Args: { "p_institution_id": string,"p_period": string }; Returns: Json
                           },
"cancel_appointment":
{ Args: { "p_appointment_id": string,"p_by_institution": boolean,"p_institution_id": string,"p_reason": string }; Returns: boolean
                           },
"change_medication_order":
{ Args: { "p_dose": string,"p_institution_id": string,"p_instructions"?: string,"p_is_prn"?: boolean,"p_order_id": string,"p_prescriber_id"?: string,"p_prn_indication"?: string,"p_route_id": string,"p_times": (string)[] }; Returns: string
                           },
"change_patient_status":
{ Args: { "p_institution_id": string,"p_patient_id": string,"p_reason": string,"p_to_status_id": string }; Returns: boolean
                           },
"close_billing_period":
{ Args: { "p_institution_id": string,"p_period": string }; Returns: Json
                           },
"complete_clinical_record_export":
{ Args: { "p_export_id": string,"p_file_hash": string,"p_storage_path": string }; Returns: undefined
                           },
"correct_administration_time":
{ Args: { "p_administered_at": string,"p_administration_id": string,"p_institution_id": string,"p_reason": string }; Returns: string
                           },
"correct_no_show":
{ Args: { "p_appointment_id": string,"p_institution_id": string,"p_reason": string }; Returns: boolean
                           },
"create_agenda_block":
{ Args: { "p_ends_at": string,"p_institution_id": string,"p_professional_id"?: string,"p_reason": string,"p_site_id"?: string,"p_starts_at": string }; Returns: Json
                           },
"create_appointment":
{ Args: { "p_institution_id": string,"p_overbook_reason"?: string,"p_patient_id": string,"p_professional_id": string,"p_session_type_id": string,"p_site_id"?: string,"p_starts_at": string }; Returns: string
                           },
"create_appointment_series":
{ Args: { "p_first_starts_at": string,"p_frequency_weeks": number,"p_institution_id": string,"p_overbook_reason"?: string,"p_patient_id": string,"p_professional_id": string,"p_session_type_id": string,"p_site_id"?: string,"p_until": string }; Returns: Json
                           },
"create_patient":
{ Args: { "p_birth_date": string,"p_chosen_name"?: string,"p_document_number": string,"p_document_type": string,"p_email"?: string,"p_first_name": string,"p_institution_id": string,"p_last_name": string,"p_member_number"?: string,"p_payer_id"?: string,"p_phone"?: string,"p_registered_sex"?: string }; Returns: string
                           },
"deactivate_bed":
{ Args: { "p_bed_id": string,"p_institution_id": string }; Returns: boolean
                           },
"deactivate_document_type":
{ Args: { "p_institution_id": string,"p_type_id": string }; Returns: boolean
                           },
"deactivate_member":
{ Args: { "p_institution_id": string,"p_reason": string,"p_user_id": string }; Returns: boolean
                           },
"deactivate_service":
{ Args: { "p_institution_id": string,"p_service_id": string }; Returns: boolean
                           },
"delete_coverage_rule":
{ Args: { "p_institution_id": string,"p_rule_id": string }; Returns: boolean
                           },
"discard_clinical_note_addendum_draft":
{ Args: { "p_addendum_id": string,"p_institution_id": string }; Returns: boolean
                           },
"discard_clinical_note_draft":
{ Args: { "p_institution_id": string,"p_note_id": string }; Returns: boolean
                           },
"discharge_patient":
{ Args: { "p_admission_id": string,"p_discharged_at"?: string,"p_institution_id": string,"p_kind": string,"p_reason": string }; Returns: Json
                           },
"discharge_preview":
{ Args: { "p_admission_id": string,"p_institution_id": string }; Returns: Json
                           },
"end_care_team_member":
{ Args: { "p_institution_id": string,"p_member_id": string,"p_reason"?: string }; Returns: boolean
                           },
"end_coverage_exception":
{ Args: { "p_exception_id": string,"p_institution_id": string,"p_reason": string }; Returns: boolean
                           },
"end_group_activity":
{ Args: { "p_activity_id": string,"p_institution_id": string }; Returns: boolean
                           },
"end_group_enrollment":
{ Args: { "p_enrollment_id": string,"p_institution_id": string,"p_reason": string }; Returns: boolean
                           },
"end_schedule_template":
{ Args: { "p_institution_id": string,"p_template_id": string,"p_valid_to"?: string }; Returns: boolean
                           },
"enroll_in_group":
{ Args: { "p_activity_id": string,"p_institution_id": string,"p_patient_id": string }; Returns: boolean
                           },
"enter_institution":
{ Args: { "p_institution_id": string }; Returns: boolean
                           },
"hidden_clinical_document_count":
{ Args: { "p_institution_id": string,"p_patient_id": string }; Returns: number
                           },
"import_authorizations":
{ Args: { "p_apply": boolean,"p_file_name": string,"p_institution_id": string,"p_rows": Json }; Returns: Json
                           },
"import_patients":
{ Args: { "p_apply": boolean,"p_file_name": string,"p_institution_id": string,"p_rows": Json }; Returns: Json
                           },
"inpatient_alerts":
{ Args: { "p_institution_id": string }; Returns: Json
                           },
"invite_member":
{ Args: { "p_email": string,"p_full_name": string,"p_institution_id": string,"p_role_codes": (string)[] }; Returns: string
                           },
"leave_institution":
{ Args: { "p_institution_id": string }; Returns: undefined
                           },
"link_professional_user":
{ Args: { "p_institution_id": string,"p_professional_id": string,"p_user_id": string }; Returns: boolean
                           },
"list_members":
{ Args: { "p_institution_id": string }; Returns: {
              "email": string,"full_name": string,"invitation_pending": boolean,"role_codes": (string)[],"user_id": string
            }[]
                           },
"medication_round":
{ Args: { "p_date"?: string,"p_institution_id": string }; Returns: Json
                           },
"module_enabled":
{ Args: { "p_institution_id": string,"p_module_code": string }; Returns: boolean
                           },
"move_coverage_rule":
{ Args: { "p_direction": number,"p_institution_id": string,"p_rule_id": string }; Returns: boolean
                           },
"my_former_patients":
{ Args: { "p_institution_id": string }; Returns: {
              "display_name": string,"last_session_date": string,"patient_id": string
            }[]
                           },
"nursing_overview":
{ Args: { "p_institution_id": string }; Returns: Json
                           },
"open_patient_document":
{ Args: { "p_document_id": string,"p_institution_id": string }; Returns: string
                           },
"open_patient_record":
{ Args: { "p_institution_id": string,"p_patient_id": string }; Returns: {
              "access": string,"display_name": string
            }[]
                           },
"patient_administrations":
{ Args: { "p_days"?: number,"p_institution_id": string,"p_patient_id": string }; Returns: Json
                           },
"patient_admission":
{ Args: { "p_institution_id": string,"p_patient_id": string }; Returns: Json
                           },
"patient_authorizations":
{ Args: { "p_institution_id": string,"p_patient_id": string }; Returns: Json
                           },
"patient_medication":
{ Args: { "p_institution_id": string,"p_patient_id": string }; Returns: Json
                           },
"patient_nursing_controls":
{ Args: { "p_days"?: number,"p_institution_id": string,"p_patient_id": string }; Returns: Json
                           },
"patient_service_on":
{ Args: { "p_date"?: string,"p_institution_id": string,"p_patient_id": string }; Returns: Json
                           },
"prescribe_medication":
{ Args: { "p_dose": string,"p_institution_id": string,"p_instructions"?: string,"p_is_prn"?: boolean,"p_medication_id": string,"p_patient_id": string,"p_prescriber_id"?: string,"p_prn_indication"?: string,"p_route_id": string,"p_times": (string)[] }; Returns: string
                           },
"professional_availability":
{ Args: { "p_from": string,"p_institution_id": string,"p_professional_id": string,"p_to": string }; Returns: {
              "end_time": string,"ends_at": string,"site_id": string,"site_name": string,"slot_date": string,"start_time": string,"starts_at": string
            }[]
                           },
"record_administration":
{ Args: { "p_administered_at"?: string,"p_institution_id": string,"p_order_id": string,"p_reason_code"?: string,"p_reason_note"?: string,"p_scheduled_date"?: string,"p_scheduled_time"?: string,"p_status": string }; Returns: string
                           },
"record_billing_export":
{ Args: { "p_institution_id": string,"p_payer_id"?: string,"p_period": string }; Returns: boolean
                           },
"record_clinical_record_view":
{ Args: { "p_institution_id": string,"p_patient_id": string }; Returns: boolean
                           },
"record_involuntary_communication":
{ Args: { "p_admission_id": string,"p_communicated_at": string,"p_institution_id": string,"p_notes"?: string,"p_recipient": string }; Returns: string
                           },
"record_nursing_control":
{ Args: { "p_diastolic"?: number,"p_heart_rate"?: number,"p_institution_id": string,"p_note"?: string,"p_patient_id": string,"p_spo2"?: number,"p_systolic"?: number,"p_taken_at"?: string,"p_temperature"?: number }; Returns: Json
                           },
"register_authorization_payment":
{ Args: { "p_amount"?: number,"p_authorization_id": string,"p_institution_id": string,"p_paid_on": string }; Returns: boolean
                           },
"register_patient_document":
{ Args: { "p_document_date": string,"p_document_id": string,"p_document_type_id": string,"p_institution_id": string,"p_original_name": string,"p_patient_id": string,"p_title"?: string }; Returns: boolean
                           },
"remove_agenda_block":
{ Args: { "p_block_id": string,"p_institution_id": string }; Returns: boolean
                           },
"remove_holiday":
{ Args: { "p_holiday_id": string,"p_institution_id": string }; Returns: boolean
                           },
"reopen_billing_period":
{ Args: { "p_institution_id": string,"p_period": string,"p_reason": string }; Returns: boolean
                           },
"request_admission_extension":
{ Args: { "p_admission_id": string,"p_days": number,"p_institution_id": string,"p_reason": string }; Returns: string
                           },
"request_authorization":
{ Args: { "p_institution_id": string,"p_patient_id": string,"p_period": string,"p_service_id"?: string }; Returns: string
                           },
"rerequest_authorization":
{ Args: { "p_authorization_id": string,"p_institution_id": string,"p_reason": string }; Returns: boolean
                           },
"reschedule_appointment":
{ Args: { "p_appointment_id": string,"p_institution_id": string,"p_new_starts_at": string,"p_overbook_reason"?: string,"p_site_id"?: string }; Returns: string
                           },
"respond_admission_extension":
{ Args: { "p_approved": boolean,"p_days"?: number,"p_extension_id": string,"p_institution_id": string,"p_reason"?: string }; Returns: boolean
                           },
"respond_authorization":
{ Args: { "p_approved": boolean,"p_authorization_id": string,"p_expires_on"?: string,"p_institution_id": string,"p_payer_reference"?: string,"p_quantity"?: number,"p_reason"?: string }; Returns: boolean
                           },
"save_bed":
{ Args: { "p_bed_id"?: string,"p_institution_id": string,"p_name": string,"p_room_id": string }; Returns: string
                           },
"save_clinical_note_addendum_draft":
{ Args: { "p_addendum_id"?: string,"p_body": string,"p_institution_id": string,"p_note_id": string }; Returns: string
                           },
"save_clinical_note_draft":
{ Args: { "p_appointment_id"?: string,"p_body": string,"p_institution_id": string,"p_note_id"?: string,"p_patient_id": string }; Returns: string
                           },
"save_coverage_rule":
{ Args: { "p_institution_id": string,"p_min_weekly_frequency": number,"p_modality": string,"p_payer_id": string,"p_payer_operator": string,"p_result_kind": string,"p_rule_id"?: string,"p_service_id": string,"p_status_ids": (string)[] }; Returns: string
                           },
"save_document_type":
{ Args: { "p_institution_id": string,"p_is_clinical_record": boolean,"p_name": string,"p_type_id"?: string }; Returns: string
                           },
"save_group_activity":
{ Args: { "p_activity_id"?: string,"p_institution_id": string,"p_name": string,"p_professional_id": string,"p_site_id"?: string,"p_start_time"?: string,"p_weekday"?: number }; Returns: string
                           },
"save_group_session":
{ Args: { "p_absent"?: (string)[],"p_activity_id": string,"p_institution_id": string,"p_observation": string,"p_present"?: (string)[],"p_session_date": string,"p_topic": string }; Returns: string
                           },
"save_import_mapping":
{ Args: { "p_institution_id": string,"p_kind": string,"p_source_text": string,"p_target_id": string }; Returns: boolean
                           },
"save_medication":
{ Args: { "p_institution_id": string,"p_medication_id"?: string,"p_name": string,"p_presentation"?: string }; Returns: string
                           },
"save_room":
{ Args: { "p_institution_id": string,"p_name": string,"p_room_id"?: string,"p_site_id": string }; Returns: string
                           },
"save_service":
{ Args: { "p_code"?: string,"p_institution_id": string,"p_name": string,"p_service_id"?: string,"p_unit": string }; Returns: string
                           },
"save_vital_sign_range":
{ Args: { "p_institution_id": string,"p_max"?: number,"p_min"?: number,"p_sign": string }; Returns: boolean
                           },
"search_patients":
{ Args: { "p_institution_id": string,"p_limit"?: number,"p_query": string }; Returns: {
              "birth_date": string,"chosen_name": string,"document_number": string,"document_type": string,"first_name": string,"id": string,"last_name": string,"status_name": string
            }[]
                           },
"set_admission_authorized_days":
{ Args: { "p_admission_id": string,"p_days": number,"p_institution_id": string }; Returns: boolean
                           },
"set_attendance_settings":
{ Args: { "p_correction_days": number,"p_day_close_time": string,"p_institution_id": string }; Returns: boolean
                           },
"set_coverage_exception":
{ Args: { "p_institution_id": string,"p_patient_id": string,"p_reason": string,"p_service_id": string,"p_valid_from"?: string }; Returns: string
                           },
"set_default_appointment_minutes":
{ Args: { "p_institution_id": string,"p_minutes": number }; Returns: boolean
                           },
"set_member_roles":
{ Args: { "p_institution_id": string,"p_reason": string,"p_role_codes": (string)[],"p_user_id": string }; Returns: boolean
                           },
"set_patient_coverage":
{ Args: { "p_institution_id": string,"p_member_number": string,"p_patient_id": string,"p_payer_id": string,"p_valid_from": string }; Returns: boolean
                           },
"set_patient_status_billing":
{ Args: { "p_institution_id": string,"p_is_billable": boolean,"p_service_id": string,"p_status_id": string }; Returns: boolean
                           },
"set_payer_no_show_rule":
{ Args: { "p_consumes": boolean,"p_institution_id": string,"p_payer_id": string }; Returns: boolean
                           },
"set_price":
{ Args: { "p_amount": number,"p_institution_id": string,"p_payer_id": string,"p_service_id": string,"p_valid_from": string }; Returns: string
                           },
"sign_clinical_note":
{ Args: { "p_body": string,"p_institution_id": string,"p_note_id": string }; Returns: boolean
                           },
"sign_clinical_note_addendum":
{ Args: { "p_addendum_id": string,"p_body": string,"p_institution_id": string }; Returns: boolean
                           },
"sign_group_session":
{ Args: { "p_institution_id": string,"p_session_id": string }; Returns: number
                           },
"start_clinical_record_export":
{ Args: { "p_institution_id": string,"p_patient_id": string }; Returns: string
                           },
"suspend_medication_order":
{ Args: { "p_institution_id": string,"p_order_id": string,"p_reason": string }; Returns: boolean
                           },
"transfer_bed":
{ Args: { "p_admission_id": string,"p_bed_id": string,"p_institution_id": string }; Returns: boolean
                           },
"undo_appointment_step":
{ Args: { "p_appointment_id": string,"p_institution_id": string,"p_reason": string }; Returns: boolean
                           },
"update_patient":
{ Args: { "p_address": string,"p_birth_date": string,"p_chosen_name": string,"p_document_number": string,"p_document_type": string,"p_email": string,"p_first_name": string,"p_institution_id": string,"p_last_name": string,"p_patient_id": string,"p_phone": string,"p_registered_sex": string }; Returns: boolean
                           },
"void_patient_document":
{ Args: { "p_document_id": string,"p_institution_id": string,"p_reason": string }; Returns: boolean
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
