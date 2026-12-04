import { Injectable } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'

import { FormProgressModel } from '@model'

export function formProgressDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

@Injectable()
export class FormProgressService {
  constructor(
    @InjectModel(FormProgressModel.name)
    private readonly formProgressModel: Model<FormProgressModel>
  ) {}

  /** One more visit reached the step today. */
  async increment(formId: string, step: string, now = new Date()): Promise<void> {
    await this.formProgressModel.updateOne(
      { formId, day: formProgressDay(now), step },
      { $inc: { count: 1 } },
      { upsert: true }
    )
  }

  /** Visits that reached each step between the two days, both included. */
  async totals(formId: string, startAt: Date, endAt: Date): Promise<Record<string, number>> {
    const rows = await this.formProgressModel.aggregate([
      {
        $match: {
          formId,
          day: { $gte: formProgressDay(startAt), $lte: formProgressDay(endAt) }
        }
      },
      { $group: { _id: '$step', count: { $sum: '$count' } } }
    ])

    return Object.fromEntries(rows.map(row => [row._id, row.count]))
  }
}
