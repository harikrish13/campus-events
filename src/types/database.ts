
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
            "account_status": {
                  Row: {
                    "reason": string | null,"suspended_at": string | null,"suspended_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "reason"?: string | null,"suspended_at"?: string | null,"suspended_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "reason"?: string | null,"suspended_at"?: string | null,"suspended_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_status_suspended_by_fkey"
      columns: ["suspended_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "account_status_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"id": number,"reason": string | null,"target_id": string,"target_table": string,"university_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"reason"?: string | null,"target_id": string,"target_table": string,"university_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"reason"?: string | null,"target_id"?: string,"target_table"?: string,"university_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_university_id_fkey"
      columns: ["university_id"]
isOneToOne: false
      referencedRelation: "universities"
      referencedColumns: ["id"]
    }
                  ]
                },"blocked_terms": {
                  Row: {
                    "term": string
                  }
                  ComputedFields: never
                  Insert: {
                    "term": string
                  }
                  Update: {
                    "term"?: string
                  }
                  Relationships: [
                    
                  ]
                },"burst_usage": {
                  Row: {
                    "action": string,"last_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"last_at": string,"user_id": string
                  }
                  Update: {
                    "action"?: string,"last_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "burst_usage_action_fkey"
      columns: ["action"]
isOneToOne: false
      referencedRelation: "quota_limits"
      referencedColumns: ["action"]
    },{
      foreignKeyName: "burst_usage_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "id": number,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"name": string
                  }
                  Update: {
                    "id"?: number,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"comments": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"event_id": string,"id": string,"is_host_reply": boolean,"moderation": Database["public"]['Enums']["moderation_state"],"parent_comment_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string,"body": string,"created_at"?: string,"event_id": string,"id"?: string,"is_host_reply"?: boolean,"moderation"?: Database["public"]['Enums']["moderation_state"],"parent_comment_id"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"event_id"?: string,"id"?: string,"is_host_reply"?: boolean,"moderation"?: Database["public"]['Enums']["moderation_state"],"parent_comment_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_parent_comment_id_fkey"
      columns: ["parent_comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    }
                  ]
                },"event_likes": {
                  Row: {
                    "created_at": string,"event_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_likes_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_saves": {
                  Row: {
                    "created_at": string,"event_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_saves_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_saves_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "category_id": number,"created_at": string,"dedupe_key": string | null,"description": string,"ends_at": string,"event_type": Database["public"]['Enums']["event_type"],"flyer_path": string | null,"host_id": string,"id": string,"lat": number | null,"like_count": number,"lng": number | null,"meeting_url": string | null,"moderation": Database["public"]['Enums']["moderation_state"],"room_note": string | null,"starts_at": string,"status": Database["public"]['Enums']["event_status"],"title": string,"university_id": string,"visibility": Database["public"]['Enums']["event_visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": number,"created_at"?: string,"dedupe_key"?: string | null,"description"?: string,"ends_at": string,"event_type": Database["public"]['Enums']["event_type"],"flyer_path"?: string | null,"host_id"?: string,"id"?: string,"lat"?: number | null,"like_count"?: number,"lng"?: number | null,"meeting_url"?: string | null,"moderation"?: Database["public"]['Enums']["moderation_state"],"room_note"?: string | null,"starts_at": string,"status"?: Database["public"]['Enums']["event_status"],"title": string,"university_id"?: string,"visibility": Database["public"]['Enums']["event_visibility"]
                  }
                  Update: {
                    "category_id"?: number,"created_at"?: string,"dedupe_key"?: string | null,"description"?: string,"ends_at"?: string,"event_type"?: Database["public"]['Enums']["event_type"],"flyer_path"?: string | null,"host_id"?: string,"id"?: string,"lat"?: number | null,"like_count"?: number,"lng"?: number | null,"meeting_url"?: string | null,"moderation"?: Database["public"]['Enums']["moderation_state"],"room_note"?: string | null,"starts_at"?: string,"status"?: Database["public"]['Enums']["event_status"],"title"?: string,"university_id"?: string,"visibility"?: Database["public"]['Enums']["event_visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_host_university_fk"
      columns: ["host_id","university_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","university_id"]
    }
                  ]
                },"host_applications": {
                  Row: {
                    "created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_reason": string | null,"description": string,"id": string,"org_name": string,"org_role": string,"proof_url": string,"status": Database["public"]['Enums']["application_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"description": string,"id"?: string,"org_name": string,"org_role": string,"proof_url": string,"status"?: Database["public"]['Enums']["application_status"],"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_reason"?: string | null,"description"?: string,"id"?: string,"org_name"?: string,"org_role"?: string,"proof_url"?: string,"status"?: Database["public"]['Enums']["application_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "host_applications_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "host_applications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"host_follows": {
                  Row: {
                    "created_at": string,"follower_id": string,"host_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"follower_id"?: string,"host_id": string
                  }
                  Update: {
                    "created_at"?: string,"follower_id"?: string,"host_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "host_follows_follower_id_fkey"
      columns: ["follower_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "host_follows_host_id_fkey"
      columns: ["host_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string,"id": string,"university_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"id": string,"university_id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"id"?: string,"university_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_university_id_fkey"
      columns: ["university_id"]
isOneToOne: false
      referencedRelation: "universities"
      referencedColumns: ["id"]
    }
                  ]
                },"quota_limits": {
                  Row: {
                    "action": string,"burst_seconds": number,"global_daily": number | null,"per_user_daily": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"burst_seconds"?: number,"global_daily"?: number | null,"per_user_daily": number
                  }
                  Update: {
                    "action"?: string,"burst_seconds"?: number,"global_daily"?: number | null,"per_user_daily"?: number
                  }
                  Relationships: [
                    
                  ]
                },"quota_usage": {
                  Row: {
                    "action": string,"count": number,"day": string,"scope": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"count"?: number,"day": string,"scope": string
                  }
                  Update: {
                    "action"?: string,"count"?: number,"day"?: string,"scope"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "quota_usage_action_fkey"
      columns: ["action"]
isOneToOne: false
      referencedRelation: "quota_limits"
      referencedColumns: ["action"]
    }
                  ]
                },"reports": {
                  Row: {
                    "comment_id": string | null,"created_at": string,"event_id": string | null,"id": string,"reason": string,"reporter_id": string,"status": Database["public"]['Enums']["report_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_id"?: string | null,"created_at"?: string,"event_id"?: string | null,"id"?: string,"reason": string,"reporter_id"?: string,"status"?: Database["public"]['Enums']["report_status"]
                  }
                  Update: {
                    "comment_id"?: string | null,"created_at"?: string,"event_id"?: string | null,"id"?: string,"reason"?: string,"reporter_id"?: string,"status"?: Database["public"]['Enums']["report_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"universities": {
                  Row: {
                    "campus_max_lat": number,"campus_max_lng": number,"campus_min_lat": number,"campus_min_lng": number,"center_lat": number,"center_lng": number,"created_at": string,"event_max_lat": number,"event_max_lng": number,"event_min_lat": number,"event_min_lng": number,"id": string,"name": string,"slug": string,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "campus_max_lat": number,"campus_max_lng": number,"campus_min_lat": number,"campus_min_lng": number,"center_lat": number,"center_lng": number,"created_at"?: string,"event_max_lat": number,"event_max_lng": number,"event_min_lat": number,"event_min_lng": number,"id"?: string,"name": string,"slug": string,"timezone": string
                  }
                  Update: {
                    "campus_max_lat"?: number,"campus_max_lng"?: number,"campus_min_lat"?: number,"campus_min_lng"?: number,"center_lat"?: number,"center_lng"?: number,"created_at"?: string,"event_max_lat"?: number,"event_max_lng"?: number,"event_min_lat"?: number,"event_min_lng"?: number,"id"?: string,"name"?: string,"slug"?: string,"timezone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"university_domains": {
                  Row: {
                    "domain": string,"university_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "domain": string,"university_id": string
                  }
                  Update: {
                    "domain"?: string,"university_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "university_domains_university_id_fkey"
      columns: ["university_id"]
isOneToOne: false
      referencedRelation: "universities"
      referencedColumns: ["id"]
    }
                  ]
                },"user_roles": {
                  Row: {
                    "created_at": string,"granted_by": string | null,"role": Database["public"]['Enums']["app_role"],"university_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_by"?: string | null,"role": Database["public"]['Enums']["app_role"],"university_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"granted_by"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"university_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_roles_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_user_university_fk"
      columns: ["user_id","university_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","university_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "approve_host_application":
{ Args: { "p_application_id": string }; Returns: undefined
                           },
"consume_extract_quota":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"is_allowed_domain":
{ Args: { "p_domain": string }; Returns: boolean
                           },
"list_events":
{ Args: { "p_after_id"?: string,"p_after_starts"?: string,"p_category"?: number,"p_from"?: string,"p_limit"?: number,"p_q"?: string,"p_to"?: string }; Returns: {
              "category_id": number,
"created_at": string,
"dedupe_key": string | null,
"description": string,
"ends_at": string,
"event_type": Database["public"]['Enums']["event_type"],
"flyer_path": string | null,
"host_id": string,
"id": string,
"lat": number | null,
"like_count": number,
"lng": number | null,
"meeting_url": string | null,
"moderation": Database["public"]['Enums']["moderation_state"],
"room_note": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["event_status"],
"title": string,
"university_id": string,
"visibility": Database["public"]['Enums']["event_visibility"]
            }[]
                          SetofOptions: {
        from: "*"
        to: "events"
        isOneToOne: false
        isSetofReturn: true
      } },
"moderate_content":
{ Args: { "p_action": string,"p_id": string,"p_reason": string,"p_target": string }; Returns: undefined
                           },
"reject_host_application":
{ Args: { "p_application_id": string,"p_reason": string }; Returns: undefined
                           }
          }
          Enums: {
            "app_role": "host"|"moderator"|"admin","application_status": "pending"|"approved"|"rejected","event_status": "published"|"cancelled","event_type": "in_person"|"online"|"hybrid","event_visibility": "campus_only"|"open","moderation_state": "visible"|"hidden"|"removed","report_status": "pending"|"dismissed"|"actioned"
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
            "app_role": ["host", "moderator", "admin"],"application_status": ["pending", "approved", "rejected"],"event_status": ["published", "cancelled"],"event_type": ["in_person", "online", "hybrid"],"event_visibility": ["campus_only", "open"],"moderation_state": ["visible", "hidden", "removed"],"report_status": ["pending", "dismissed", "actioned"]
          }
        }
} as const
