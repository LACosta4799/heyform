import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose'
import { Document } from 'mongoose'

// Steps of a visit that aren't questions
export const FORM_PROGRESS_OPENED = '$opened'
export const FORM_PROGRESS_SUBMITTED = '$submitted'

/**
 * How many visits reached each step of a form on one day: opened it, answered
 * a question, submitted it. Only counters, nothing about who answered or what.
 * The form's analytics shows them as a drop-off funnel.
 */
@Schema()
export class FormProgressModel extends Document {
  @Prop({ required: true })
  formId: string

  // UTC day, `YYYY-MM-DD`
  @Prop({ required: true })
  day: string

  // A question id, FORM_PROGRESS_OPENED or FORM_PROGRESS_SUBMITTED
  @Prop({ required: true })
  step: string

  @Prop({ required: true, default: 0 })
  count: number
}

export const FormProgressSchema = SchemaFactory.createForClass(FormProgressModel)

FormProgressSchema.index({ formId: 1, day: 1, step: 1 }, { unique: true })
